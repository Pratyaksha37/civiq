# Deployment bundle

These files prepare deployment. No cloud resources have been created.

1. Provision a transaction-capable MongoDB replica set / Atlas database and backups.
2. Review `storage.cloudformation.json`, then validate it with `aws cloudformation validate-template --template-body file://deploy/storage.cloudformation.json`. Create a separate stack per environment, supplying `BucketName` and `WebOrigin` and acknowledging `CAPABILITY_IAM` for the managed policy. Attach `ApiStoragePolicyArn` to the API workload role. The template retains the bucket on stack deletion. See the [AWS bucket reference](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-s3-bucket.html).
3. Copy `.env.production.example` from the repository root to `deploy/.env.production`. Replace every `REPLACE_` value. Supply AWS credentials through a role or secret manager. Do not place them in browser variables or build arguments.
4. Supply your domain's TLS `fullchain.pem` and `privkey.pem` in ignored `deploy/certs/`. Configure DNS to this host. Certificates must be renewed by your hosting/certificate service; Compose does not issue certificates.
5. With Docker installed, run `docker compose -f deploy/compose.yaml config --quiet`, then `docker compose -f deploy/compose.yaml build`. Use a unique `RELEASE_TAG` and retain previous images. Build and test in staging first. Container builds have not been run in the current workspace because Docker is unavailable.
6. Start with `docker compose -f deploy/compose.yaml up -d`. The application ports are private; expose only the included TLS ingress. That ingress routes `/api/v1/` straight to Express and overwrites forwarded IP headers. The subnet must match `TRUST_PROXY`; change both if it conflicts with your network. Running behind another proxy requires a deliberate trusted-client-IP configuration.
7. Bootstrap the first admin through the API image: `docker compose -f deploy/compose.yaml exec api node apps/api/dist/bootstrap-admin.js`. It prompts interactively; there are no default credentials. Create wards/departments, staff, then staff scopes in the dashboard.
8. Smoke-test real S3 uploads, SMTP password recovery and HTTPS cookies before opening the service. Local tests do not prove those integrations.

The web image uses Next.js standalone output; the API image has production dependencies and compiled modules. Both run as an unprivileged user. See [Docker multi-stage builds](https://docs.docker.com/get-started/docker-concepts/building-images/multi-stage-builds/) and [pnpm's Docker guidance](https://pnpm.io/docker).

The tile URL is public build-time configuration. Set `NEXT_PUBLIC_MAP_TILE_URL` in the shell invoking Compose to use your licensed provider and rebuild the web image. Do not use a private API key. The default OpenStreetMap service has a [usage policy](https://operations.osmfoundation.org/policies/tiles/) and is not a production SLA.

S3 quarantine objects expire after one day. Previous ready-object versions expire after 30 days. Current evidence is retained until an operator-approved retention workflow removes it. Versioned deletion leaves recoverable prior versions until lifecycle expiry. The operator must set the real retention/legal policy before accepting public reports.

Run one API replica with these process-local rate limits. Add trusted ingress/distributed limits before scaling. The bundle intentionally does not deploy a public database, Redis or Kubernetes.
