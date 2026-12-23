{{- define "livraison.labels" -}}
app.kubernetes.io/name: {{ .name }}
app.kubernetes.io/part-of: livraison
app.kubernetes.io/managed-by: {{ .root.Release.Service }}
{{- end }}

{{- define "livraison.containerSecurity" -}}
allowPrivilegeEscalation: false
readOnlyRootFilesystem: true
capabilities: { drop: [ALL] }
{{- end }}
