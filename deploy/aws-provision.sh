#!/usr/bin/env bash
set -euo pipefail

# Idempotent AWS CLI provisioning script for Kinesis on AWS Free Plan:
#   - EC2 Graviton (t4g.micro, Arm64, 1 GB RAM, 2 vCPU) running Amazon Linux 2023
#   - CpuCredits=standard (prevents unexpected T4g unlimited surplus credit charges)
#   - IMDSv2 required + HttpPutResponseHopLimit=2 (for Docker bridge containers)
#   - Encrypted gp3 EBS root volume
#   - Security Group with ZERO inbound rules (SSM Session Manager + outbound cloudflared)
#   - IAM Role + Instance Profile (AmazonSSMManagedInstanceCore + SSM Parameter read + optional S3 backup)
#   - ZERO secrets embedded in EC2 user-data
#
# Usage:
#   ./deploy/aws-provision.sh --dry-run
#   AWS_REGION=us-east-1 S3_BACKUP_BUCKET=my-kinesis-backups ./deploy/aws-provision.sh

AWS_REGION="${AWS_REGION:-us-east-1}"
APP_NAME="${APP_NAME:-kinesis}"
INSTANCE_TYPE="${INSTANCE_TYPE:-t4g.micro}"
VOLUME_SIZE_GB="${VOLUME_SIZE_GB:-10}"
S3_BACKUP_BUCKET="${S3_BACKUP_BUCKET:-}"
DRY_RUN=false

for arg in "$@"; do
  case "${arg}" in
    --dry-run)
      DRY_RUN=true
      ;;
    -h|--help)
      sed -n '3,16p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: ${arg}" >&2
      exit 1
      ;;
  esac
done

SG_NAME="${APP_NAME}-ec2-sg"
ROLE_NAME="${APP_NAME}-ec2-role"
PROFILE_NAME="${APP_NAME}-ec2-profile"
LT_NAME="${APP_NAME}-ec2-lt"
INSTANCE_TAG_NAME="${APP_NAME}-app"
SSM_AMI_PARAM="/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"

echo "==> Checking AWS identity and Free Plan status (region: ${AWS_REGION})"
ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
echo "    Account ID: ${ACCOUNT_ID}"
aws freetier get-account-plan-state || true

echo "==> Planned resources:"
echo "    Region:           ${AWS_REGION}"
echo "    Instance type:    ${INSTANCE_TYPE} (Arm64, CpuCredits=standard)"
echo "    AMI parameter:    ${SSM_AMI_PARAM}"
echo "    Root EBS volume:  ${VOLUME_SIZE_GB} GB gp3 (encrypted)"
echo "    Security group:   ${SG_NAME} (0 inbound rules)"
echo "    IAM role/profile: ${ROLE_NAME} / ${PROFILE_NAME}"
echo "    Launch template:  ${LT_NAME} (IMDSv2 required, hop limit 2)"
echo "    Instance tag:     Name=${INSTANCE_TAG_NAME}"
if [ -n "${S3_BACKUP_BUCKET}" ]; then
  echo "    S3 backup bucket: ${S3_BACKUP_BUCKET} (private, SSE-AES256, 30-day expiry)"
else
  echo "    S3 backup bucket: (none; local snapshots only)"
fi

if [ "${DRY_RUN}" = true ]; then
  echo "==> Dry run complete. No AWS resources were created or modified."
  exit 0
fi

# 1. Verify current-generation instance offering in target region
aws ec2 describe-instance-type-offerings \
  --region "${AWS_REGION}" \
  --location-type region \
  --filters "Name=instance-type,Values=${INSTANCE_TYPE}" \
  --query 'InstanceTypeOfferings[0].InstanceType' \
  --output text | grep -qx "${INSTANCE_TYPE}"

# 2. Resolve default VPC and latest Amazon Linux 2023 Arm64 AMI
VPC_ID="$(aws ec2 describe-vpcs \
  --region "${AWS_REGION}" \
  --filters "Name=is-default,Values=true" \
  --query 'Vpcs[0].VpcId' \
  --output text)"
if [ -z "${VPC_ID}" ] || [ "${VPC_ID}" = "None" ]; then
  echo "ERROR: No default VPC found in ${AWS_REGION}." >&2
  exit 1
fi

AMI_ID="$(aws ssm get-parameter \
  --region "${AWS_REGION}" \
  --name "${SSM_AMI_PARAM}" \
  --query 'Parameter.Value' \
  --output text)"
echo "==> Using AMI ${AMI_ID} in default VPC ${VPC_ID}"

# 3. Optional private S3 backup bucket (encrypted, public access blocked, 30-day expiry)
if [ -n "${S3_BACKUP_BUCKET}" ]; then
  if aws s3api head-bucket --bucket "${S3_BACKUP_BUCKET}" 2>/dev/null; then
    echo "==> S3 backup bucket already exists: ${S3_BACKUP_BUCKET}"
  else
    echo "==> Creating S3 backup bucket: ${S3_BACKUP_BUCKET}"
    if [ "${AWS_REGION}" = "us-east-1" ]; then
      aws s3api create-bucket --bucket "${S3_BACKUP_BUCKET}" --region "${AWS_REGION}"
    else
      aws s3api create-bucket \
        --bucket "${S3_BACKUP_BUCKET}" \
        --region "${AWS_REGION}" \
        --create-bucket-configuration "LocationConstraint=${AWS_REGION}"
    fi
  fi

  aws s3api put-public-access-block \
    --bucket "${S3_BACKUP_BUCKET}" \
    --public-access-block-configuration \
      "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"

  aws s3api put-bucket-encryption \
    --bucket "${S3_BACKUP_BUCKET}" \
    --server-side-encryption-configuration \
      '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'

  aws s3api put-bucket-lifecycle-configuration \
    --bucket "${S3_BACKUP_BUCKET}" \
    --lifecycle-configuration \
      '{"Rules":[{"ID":"expire-backups-30d","Status":"Enabled","Filter":{"Prefix":"backups/"},"Expiration":{"Days":30}}]}'
fi

# 4. Security Group with ZERO inbound rules (SSM + outbound cloudflared only)
SG_ID="$(aws ec2 describe-security-groups \
  --region "${AWS_REGION}" \
  --filters "Name=group-name,Values=${SG_NAME}" "Name=vpc-id,Values=${VPC_ID}" \
  --query 'SecurityGroups[0].GroupId' \
  --output text)"
if [ -z "${SG_ID}" ] || [ "${SG_ID}" = "None" ]; then
  echo "==> Creating security group ${SG_NAME} (zero inbound rules)"
  SG_ID="$(aws ec2 create-security-group \
    --region "${AWS_REGION}" \
    --group-name "${SG_NAME}" \
    --description "Kinesis zero-inbound security group (SSM + Cloudflare Tunnel)" \
    --vpc-id "${VPC_ID}" \
    --query 'GroupId' \
    --output text)"
  aws ec2 create-tags \
    --region "${AWS_REGION}" \
    --resources "${SG_ID}" \
    --tags "Key=Name,Value=${SG_NAME}" "Key=App,Value=${APP_NAME}"
else
  echo "==> Reusing security group ${SG_NAME} (${SG_ID})"
fi

# 5. IAM Role + Instance Profile (least-privilege SSM + optional S3 backup)
TRUST_POLICY='{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {"Service": "ec2.amazonaws.com"},
      "Action": "sts:AssumeRole"
    }
  ]
}'

if aws iam get-role --role-name "${ROLE_NAME}" >/dev/null 2>&1; then
  echo "==> Reusing IAM role ${ROLE_NAME}"
else
  echo "==> Creating IAM role ${ROLE_NAME}"
  aws iam create-role \
    --role-name "${ROLE_NAME}" \
    --assume-role-policy-document "${TRUST_POLICY}" >/dev/null
fi

aws iam attach-role-policy \
  --role-name "${ROLE_NAME}" \
  --policy-arn "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"

SSM_READ_POLICY="$(cat <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["ssm:GetParameter"],
      "Resource": "arn:aws:ssm:${AWS_REGION}:${ACCOUNT_ID}:parameter/${APP_NAME}/*"
    }
  ]
}
EOF
)"
aws iam put-role-policy \
  --role-name "${ROLE_NAME}" \
  --policy-name "${APP_NAME}-ssm-read" \
  --policy-document "${SSM_READ_POLICY}"

if [ -n "${S3_BACKUP_BUCKET}" ]; then
  S3_BACKUP_POLICY="$(cat <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:ListBucket"],
      "Resource": "arn:aws:s3:::${S3_BACKUP_BUCKET}"
    },
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject"],
      "Resource": "arn:aws:s3:::${S3_BACKUP_BUCKET}/*"
    }
  ]
}
EOF
)"
  aws iam put-role-policy \
    --role-name "${ROLE_NAME}" \
    --policy-name "${APP_NAME}-s3-backup" \
    --policy-document "${S3_BACKUP_POLICY}"
fi

if aws iam get-instance-profile --instance-profile-name "${PROFILE_NAME}" >/dev/null 2>&1; then
  echo "==> Reusing IAM instance profile ${PROFILE_NAME}"
else
  echo "==> Creating IAM instance profile ${PROFILE_NAME}"
  aws iam create-instance-profile --instance-profile-name "${PROFILE_NAME}" >/dev/null
  aws iam add-role-to-instance-profile \
    --instance-profile-name "${PROFILE_NAME}" \
    --role-name "${ROLE_NAME}"
  echo "    Waiting 10s for IAM instance profile propagation..."
  sleep 10
fi

# 6. User Data bootstrap (ZERO secrets — installs Docker, Compose v2, 1 GB swap)
USER_DATA_RAW="$(cat <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

dnf update -y
dnf install -y docker git curl gzip
systemctl enable --now docker
usermod -aG docker ec2-user || true

# Install Docker Compose v2 CLI plugin (Arm64)
mkdir -p /usr/local/lib/docker/cli-plugins
COMPOSE_VERSION="v2.32.4"
curl -fsSL \
  "https://github.com/docker/compose/releases/download/${COMPOSE_VERSION}/docker-compose-linux-aarch64" \
  -o /usr/local/lib/docker/cli-plugins/docker-compose
chmod +x /usr/local/lib/docker/cli-plugins/docker-compose

# Provision 1 GB swap file for headroom on t4g.micro (1 GB RAM)
if ! swapon --show=NAME --noheadings | grep -qx "/swapfile"; then
  if [ ! -f /swapfile ]; then
    fallocate -l 1024M /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=1024
  fi
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q "^/swapfile " /etc/fstab || echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi
cat > /etc/sysctl.d/99-kinesis-swap.conf <<'SYSCTL'
vm.swappiness=10
vm.vfs_cache_pressure=50
SYSCTL
sysctl --system >/dev/null

mkdir -p /opt/kinesis /var/backups/kinesis
chown -R ec2-user:ec2-user /opt/kinesis /var/backups/kinesis
EOF
)"
USER_DATA_B64="$(printf '%s' "${USER_DATA_RAW}" | base64 -w 0)"

LT_DATA="$(cat <<EOF
{
  "ImageId": "${AMI_ID}",
  "InstanceType": "${INSTANCE_TYPE}",
  "IamInstanceProfile": {"Name": "${PROFILE_NAME}"},
  "SecurityGroupIds": ["${SG_ID}"],
  "CreditSpecification": {"CpuCredits": "standard"},
  "MetadataOptions": {
    "HttpEndpoint": "enabled",
    "HttpTokens": "required",
    "HttpPutResponseHopLimit": 2
  },
  "BlockDeviceMappings": [
    {
      "DeviceName": "/dev/xvda",
      "Ebs": {
        "VolumeSize": ${VOLUME_SIZE_GB},
        "VolumeType": "gp3",
        "Encrypted": true,
        "DeleteOnTermination": true
      }
    }
  ],
  "UserData": "${USER_DATA_B64}",
  "TagSpecifications": [
    {
      "ResourceType": "instance",
      "Tags": [
        {"Key": "Name", "Value": "${INSTANCE_TAG_NAME}"},
        {"Key": "App", "Value": "${APP_NAME}"}
      ]
    },
    {
      "ResourceType": "volume",
      "Tags": [
        {"Key": "Name", "Value": "${INSTANCE_TAG_NAME}-root"},
        {"Key": "App", "Value": "${APP_NAME}"}
      ]
    }
  ]
}
EOF
)"

if aws ec2 describe-launch-templates --region "${AWS_REGION}" --launch-template-names "${LT_NAME}" >/dev/null 2>&1; then
  echo "==> Creating new version of launch template ${LT_NAME}"
  aws ec2 create-launch-template-version \
    --region "${AWS_REGION}" \
    --launch-template-name "${LT_NAME}" \
    --launch-template-data "${LT_DATA}" >/dev/null
else
  echo "==> Creating launch template ${LT_NAME}"
  aws ec2 create-launch-template \
    --region "${AWS_REGION}" \
    --launch-template-name "${LT_NAME}" \
    --version-description "v1" \
    --launch-template-data "${LT_DATA}" >/dev/null
fi

# 7. Idempotently launch EC2 instance (no Elastic IP — uses auto-assigned public IP for egress)
EXISTING_INSTANCE="$(aws ec2 describe-instances \
  --region "${AWS_REGION}" \
  --filters \
    "Name=tag:Name,Values=${INSTANCE_TAG_NAME}" \
    "Name=instance-state-name,Values=pending,running,stopping,stopped" \
  --query 'Reservations[0].Instances[0].InstanceId' \
  --output text)"

if [ -n "${EXISTING_INSTANCE}" ] && [ "${EXISTING_INSTANCE}" != "None" ]; then
  INSTANCE_ID="${EXISTING_INSTANCE}"
  echo "==> Reusing existing EC2 instance: ${INSTANCE_ID}"
else
  echo "==> Launching ${INSTANCE_TYPE} EC2 instance from ${LT_NAME}"
  INSTANCE_ID="$(aws ec2 run-instances \
    --region "${AWS_REGION}" \
    --launch-template "LaunchTemplateName=${LT_NAME},Version=\$Latest" \
    --count 1 \
    --query 'Instances[0].InstanceId' \
    --output text)"
  echo "==> Launched instance: ${INSTANCE_ID}"
  echo "    Waiting for instance running status..."
  aws ec2 wait instance-running --region "${AWS_REGION}" --instance-ids "${INSTANCE_ID}"
fi

echo ""
echo "==> Provisioning complete!"
echo "    Instance ID: ${INSTANCE_ID}"
echo ""
echo "Next steps:"
echo "  1. Store your Cloudflare Tunnel token securely in SSM Parameter Store:"
echo "     aws ssm put-parameter --region ${AWS_REGION} --name /${APP_NAME}/cloudflare-tunnel-token --type SecureString --value '<TUNNEL_TOKEN>'"
echo "  2. Connect keyless via SSM Session Manager (once cloud-init finishes ~1-2 min):"
echo "     aws ssm start-session --region ${AWS_REGION} --target ${INSTANCE_ID}"
echo "  3. Follow deploy/README.md steps 5-8 to start containers and import Calistree history."
echo "  4. Create a \$10/month AWS Budget alert in us-east-1 (see deploy/README.md section 2)."
