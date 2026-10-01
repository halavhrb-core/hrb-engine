# HRB photo storage setup

Object storage is the private location where HRB saves uploaded images, not an app customers install. Provision under the platform owner account. An authenticated cloud account is required; no OCI account configuration was present on HRB705 at 2026-10-01 inspection.

1. Create or sign in to Oracle Cloud: https://www.oracle.com/cloud/sign-in.html
2. Select Saudi Arabia Central (Riyadh), region me-riyadh-1, or Saudi Arabia West (Jeddah), me-jeddah-1. Create a private Object Storage bucket for HRB. Keep public access disabled.
3. Grant a dedicated principal only the bucket permissions required by HRB. Create Customer Secret Keys for S3 compatibility (Access Key and Secret Key). Do not send keys in chat.
4. Provide the namespace, private bucket name and region; enter the two keys through protected server configuration. Endpoint format: https://<namespace>.compat.objectstorage.<region>.oci.customer-oci.com
5. Configure HRB_S3_ENDPOINT, HRB_S3_BUCKET, HRB_S3_REGION, HRB_S3_ACCESS_KEY_ID and HRB_S3_SECRET_ACCESS_KEY in the managed runtime environment with root-only file permissions. Check actual systemd EnvironmentFile loading; an unused env file is not evidence of runtime readiness. Do not set a public base URL for private customer photographs.
6. Configure bucket CORS for exactly https://hrb.it.com, with GET/HEAD/PUT and required upload headers. Test signed upload, HEAD integrity verification and signed download using an isolated test prefix. Preserve proof without signed URLs or secret values.
7. Confirm data-location/admission evidence and then test the real phone flow. Storage readiness alone does not activate image analysis; a configured vision provider and customer consent remain separate.

Official S3 API setup: https://docs.oracle.com/en-us/iaas/Content/Object/Tasks/s3compatibleapi.htm
Official regions: https://docs.oracle.com/en-us/iaas/Content/General/Concepts/regions.htm
