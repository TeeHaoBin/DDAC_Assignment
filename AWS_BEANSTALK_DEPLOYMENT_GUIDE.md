# AWS Elastic Beanstalk Deployment Guide for .NET Backend

## Prerequisites

### 1. Check Installation for AWS CLI and EB CLI
```bash
which aws
which eb
```

### 2. Check if your AWS credentials are configured
```bash
aws configure list
```

## Step 1: Prepare Backend for Beanstalk

```bash
cd backend && pwd
```

## Step 2: Add Health Check Endpoint (Critical Fix)

**Problem**: Load balancer health checks fail on root path `/`

**Solution**: Add a health check endpoint in `Program.cs`:

```csharp
app.MapControllers();

// Health check endpoint for load balancer
app.MapGet("/", () => "MedPal API is running!");
```

## Step 3: Publish the Application (Critical Step)

**Problem**: EB needs runtime configuration files that are only generated during publish

```bash
cd backend
dotnet publish -c Release -o ./publish
```

**This creates the required `.runtimeconfig.json` file**

## Step 4: Initialize Elastic Beanstalk

```bash
eb init
```

**Selections:**
- Select region: `7) ap-southeast-1 : Asia Pacific (Singapore)`
- Application Name: Press Enter for default `backend` or type custom name
- Platform: Auto-detects `.NET Core` - press Enter
- Platform version: Choose `.NET 8 running on 64bit Amazon Linux 2023`
- SSH setup: Type `Y` for yes (recommended for debugging)
- Keypair name: Press Enter for default `aws-eb`
- Passphrase: Enter passphrase or leave empty

## Step 5: Create Environment

```bash
eb create
```

**Selections:**
- Environment Name: `medpal-backend-prod` (or your preference)
- DNS CNAME prefix: `ddac-medpal` (becomes your URL)
- Load balancer type: `2) application`
- Spot Fleet requests: `n` (No - for reliable academic project)
- Service role: Press ENTER (auto-creates required role)

**Expected Result**: Initial deployment will FAIL due to missing runtime config

## Step 6: Fix Deployment Configuration

### Create proper deployment package:
```bash
cd backend/publish
zip -r ../medpal-api-fixed.zip . -x "*.DS_Store"
```

### Update EB configuration:
Edit `backend/.elasticbeanstalk/config.yml`:
```yaml
global:
  application_name: medpal-backend
  branch: null
  default_ec2_keyname: aws-eb
  default_platform: .NET 8 running on 64bit Amazon Linux 2023
  default_region: ap-southeast-1
  include_git_submodules: true
  instance_profile: null
  platform_name: null
  platform_version: null
  profile: null
  repository: null
  sc: null
  workspace_type: Application

deploy:
  artifact: medpal-api-fixed.zip
```

## Step 7: Deploy Fixed Application

```bash
cd backend
eb deploy
```

## Step 8: Verify Deployment

### Check status:
```bash
eb status
```

### Check health:
```bash
eb health
```

**Expected Results:**
- Status: Ready ✅
- Health: Ok (100% 2xx responses) ✅
- URL: `https://your-cname.ap-southeast-1.elasticbeanstalk.com`

### Test API:
```bash
curl https://your-app-url.elasticbeanstalk.com/
# Should return: "MedPal API is running!"
```

## Step 9: Configure IAM Permissions for AWS Services

Your application uses multiple AWS services that need permissions:

### Method 1: Through IAM Console (Recommended)

1. Open **AWS IAM Console** in a new tab
2. Go to **Roles** → Search for `aws-elasticbeanstalk-ec2-role`
3. Click on the `aws-elasticbeanstalk-ec2-role` (NOT the service role)
4. Click **"Add permissions"** → **"Attach policies"**
5. Search and attach these policies:
   - `AmazonS3FullAccess` (for file storage)
   - `AmazonDynamoDBFullAccess` (for database)
   - `AmazonBedrockFullAccess` (for AI/chat)
   - `AmazonSNSFullAccess` (for notifications)
   - `AmazonCognitoPowerUser` (for authentication)

### Method 2: Through Elastic Beanstalk Console (Alternative)

1. Go to **AWS Console** → **Elastic Beanstalk** → **Your Environment**
2. **Configuration** → Click **"Edit"** next to **"Service access Info"**
3. Look for EC2 instance profile options (if available)

### Important Notes:

- **Use `aws-elasticbeanstalk-ec2-role`** - This is the role your application runs under
- **Do NOT modify `aws-elasticbeanstalk-service-role`** - This is for EB service management only
- The EC2 role is what your .NET application code uses to access AWS services

### Verification:

After adding policies, your `aws-elasticbeanstalk-ec2-role` should have:
- ✅ AmazonBedrockFullAccess
- ✅ AmazonCognitoPowerUser  
- ✅ AmazonDynamoDBFullAccess
- ✅ AmazonS3FullAccess
- ✅ AmazonSNSFullAccess
- ✅ AWSElasticBeanstalkMulticontainerDocker (default)
- ✅ AWSElasticBeanstalkWebTier (default)
- ✅ AWSElasticBeanstalkWorkerTier (default)

## Step 10: Update CORS for Frontend Integration

Your backend is already configured to accept requests from:
- `http://localhost:3000` (local development)
- `https://localhost:3000` (local HTTPS)
- `https://*.vercel.app` (any Vercel deployment)

## Common Issues and Solutions

### Issue 1: "Missing .runtimeconfig.json"
**Solution**: Always run `dotnet publish` before deployment

### Issue 2: Health check failures (HTTP 4xx errors)
**Solution**: Add root endpoint `app.MapGet("/", () => "API is running!");`

### Issue 3: "Operation Denied" for SSH key creation
**Solution**: Skip SSH setup with `n` or add `ec2:ImportKeyPair` permission

### Issue 4: Application not accessible externally
**Solution**: Check security groups and ensure health checks are passing

## Maintenance Commands

### Redeploy after code changes:
```bash
dotnet publish -c Release -o ./publish
cd publish && zip -r ../medpal-api-fixed.zip . -x "*.DS_Store"
cd .. && eb deploy
```

### View logs:
```bash
eb logs --all
```

### Check events:
```bash
eb events
```

## Frontend Integration

Update your frontend environment variable:
```bash
NEXT_PUBLIC_API_BASE_URL=http://your-app.ap-southeast-1.elasticbeanstalk.com
```

## Cost Optimization (Academic Projects)

After deployment, consider switching to single instance:
1. **AWS Console** → **Elastic Beanstalk** → **Configuration** → **Capacity**
2. Change from "Load balanced" to "Single instance"
3. Saves money by removing load balancer costs

## Security Note

For production, replace `https://*.vercel.app` in CORS with specific domains for better security.

---

**Final URL**: `https://ddac-medpal.ap-southeast-1.elasticbeanstalk.com`

**Status**: ✅ Deployed and Healthy