// Pipeline CI : tests -> build -> scan Trivy -> push Amazon ECR -> mise à jour GitOps (ArgoCD)
//
// Credentials à créer dans Jenkins (Manage Jenkins > Credentials) :
//   aws-ecr       "Username with password" : Access Key ID / Secret Access Key de l'utilisateur IAM jenkins-ci
//   github-token  "Username with password" : utilisateur GitHub / token avec le droit "Contents: write"
def SERVICES = ['api-gateway', 'order-service', 'delivery-service', 'notification-service', 'frontend']

pipeline {
    agent any

    parameters {
        string(name: 'AWS_REGION', defaultValue: 'eu-north-1', description: 'Région AWS du registre ECR')
        booleanParam(name: 'DEPLOY', defaultValue: true, description: 'Mettre à jour le tag dans Git (ArgoCD déploie ensuite)')
    }

    environment {
        // Explicite : au tout premier build, Jenkins n'exporte pas encore les paramètres vers le shell.
        AWS_REGION  = "${params.AWS_REGION}"
        TRIVY_IMAGE = 'aquasec/trivy:0.77.0' // version figée, jamais "latest"
        VALUES_FILE = 'helm/livraison/values-aws.yaml'
    }

    triggers { pollSCM('H/5 * * * *') } // un push sur GitHub lance le pipeline (en 5 min maximum)

    options {
        timestamps()
        disableConcurrentBuilds()
        timeout(time: 45, unit: 'MINUTES')
        buildDiscarder(logRotator(numToKeepStr: '15'))
    }

    stages {
        stage('Préparation') {
            steps {
                script {
                    // Le commit "deploy: images ..." est fait par ce pipeline : ne pas reconstruire en boucle.
                    def message = sh(script: 'git log -1 --pretty=%s', returnStdout: true).trim()
                    if (message.startsWith('deploy: images') && currentBuild.getBuildCauses('hudson.triggers.SCMTrigger$SCMTriggerCause')) {
                        env.SKIP = 'true'
                        currentBuild.result = 'NOT_BUILT'
                        currentBuild.displayName = "#${env.BUILD_NUMBER} (déploiement, rien à construire)"
                        return
                    }
                    // Tag unique : numéro de build + hash du commit
                    env.IMAGE_TAG = "${env.BUILD_NUMBER}-${sh(script: 'git rev-parse --short=8 HEAD', returnStdout: true).trim()}"
                    currentBuild.displayName = "#${env.IMAGE_TAG}"
                }
            }
        }

        stage('Tests unitaires') {
            when { expression { env.SKIP != 'true' } }
            steps {
                // Le code est copié dans l'image de test : aucun montage de volume nécessaire.
                sh '''
                    docker build -t livraison-tests:$IMAGE_TAG -f jenkins/Dockerfile.tests services
                    docker run --rm livraison-tests:$IMAGE_TAG
                '''
            }
        }

        stage('Build des images') {
            when { expression { env.SKIP != 'true' } }
            steps {
                script {
                    SERVICES.each { svc ->
                        sh "docker build --pull -t livraison/${svc}:${env.IMAGE_TAG} -f services/${svc}/Dockerfile services"
                    }
                }
            }
        }

        stage('Scan Trivy') {
            when { expression { env.SKIP != 'true' } }
            steps {
                script {
                    SERVICES.each { svc ->
                        def trivy = "docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v trivy-cache:/root/.cache/ ${env.TRIVY_IMAGE} image --scanners vuln --no-progress"
                        def image = "livraison/${svc}:${env.IMAGE_TAG}"
                        // 1. Rapport complet, archivé
                        sh "mkdir -p rapports && ${trivy} --severity HIGH,CRITICAL ${image} > rapports/trivy-${svc}.txt"
                        // 2. Barrière : le pipeline échoue s'il existe une vulnérabilité critique
                        sh "${trivy} --severity CRITICAL --exit-code 1 ${image}"
                    }
                }
            }
            post {
                always { archiveArtifacts artifacts: 'rapports/*.txt', allowEmptyArchive: true }
            }
        }

        stage('Push Amazon ECR') {
            when { expression { env.SKIP != 'true' } }
            steps {
                withCredentials([usernamePassword(credentialsId: 'aws-ecr', usernameVariable: 'AWS_ACCESS_KEY_ID', passwordVariable: 'AWS_SECRET_ACCESS_KEY')]) {
                    script {
                        def account = sh(script: 'aws sts get-caller-identity --query Account --output text', returnStdout: true).trim()
                        env.REGISTRY = "${account}.dkr.ecr.${params.AWS_REGION}.amazonaws.com"
                        sh 'aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "$REGISTRY"'
                        SERVICES.each { svc ->
                            sh """
                                docker tag livraison/${svc}:${env.IMAGE_TAG} ${env.REGISTRY}/livraison/${svc}:${env.IMAGE_TAG}
                                docker push ${env.REGISTRY}/livraison/${svc}:${env.IMAGE_TAG}
                            """
                        }
                    }
                }
            }
        }

        stage('Mise à jour GitOps') {
            when { expression { params.DEPLOY && env.SKIP != 'true' } }
            steps {
                withCredentials([usernamePassword(credentialsId: 'github-token', usernameVariable: 'GIT_USER', passwordVariable: 'GIT_TOKEN')]) {
                    // Jenkins ne touche jamais au cluster : il modifie Git, ArgoCD synchronise.
                    sh '''
                        git fetch origin main
                        git checkout -B main origin/main
                        sed -i "s|^  registry:.*|  registry: $REGISTRY/livraison|; s|^  tag:.*|  tag: \\"$IMAGE_TAG\\"|" "$VALUES_FILE"
                        if git diff --quiet; then echo "Rien à déployer"; exit 0; fi
                        git -c user.name=jenkins -c user.email=jenkins@localhost commit -am "deploy: images $IMAGE_TAG [ci skip]"
                        git -c credential.helper='!f() { echo "username=$GIT_USER"; echo "password=$GIT_TOKEN"; }; f' push origin main
                    '''
                }
            }
        }
    }

    post {
        always {
            sh '''
                [ "$SKIP" = "true" ] && exit 0
                docker logout "$REGISTRY" >/dev/null 2>&1 || true
                docker images --format '{{.Repository}}:{{.Tag}}' | grep ":$IMAGE_TAG$" | xargs -r docker rmi -f >/dev/null || true
            '''
        }
        success { echo "Images publiées avec le tag ${env.IMAGE_TAG}" }
    }
}
