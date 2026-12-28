# Tune Garden — backend

**Status: DEPLOYED** (stack `music-garden`, us-east-1). Cognito (a generated garden name + a four-word passphrase; nothing personal, no email — TUN-93, [What an account may hold](#what-an-account-may-hold)) + an HTTP API backed by DynamoDB. Two APIs: **progress** (`GET`/`PUT /progress`, one row per user) and **songs** (`POST/GET/PUT/DELETE /songs`, `GET /songs?mine` — cloud song storage per `SAVE-SHARE.md` §6; `GET /songs/{id}` is deliberately unauthenticated so share links open without an account). Deployed with **AWS SAM**; Lambdas run on nodejs24.x. All serverless, pay-per-use — at hobby traffic this is effectively free / pennies.

```
backend/
  template.yaml        # all the AWS resources (Cognito, DynamoDB ×3, API, Lambdas, the $30 budget, the cost switch)
  src/
    presignup.mjs      # the sign-up trigger Lambda: AWS SDK wiring only
    presignup-api.mjs  # refuses a name that isn't a garden name, or any personal attribute (TUN-93); auto-confirms (no email
                       #   step); at most 100 sign-ups counted a UTC day (TUN-88); no SDK
    garden-words.mjs   # the garden-name lists the trigger checks: a copy of js/garden-words.js's (TUN-93)
    progress.mjs       # the progress Lambda: AWS SDK wiring only
    progress-api.mjs   # GET/PUT the caller's own progress (no SDK, so it is testable)
    songs.mjs          # the songs Lambda: AWS SDK wiring only
    songs-api.mjs      # cloud songs CRUD (SAVE-SHARE.md §6: caps, unlisted-only; no SDK)
    validate.mjs       # what a song and progress may hold — the one place the server knows the formats
    http.mjs           # replies with fixed messages; reading a body under a byte cap
    cloud-switch.mjs   # the cost switch Lambda: AWS SDK wiring only (TUN-87)
    cloud-switch-api.mjs # switches the cloud off at the $30 budget, or on by command (no SDK, so it is testable)
    package.json
  events/              # the cost switch's payloads: switch-on/off/status.json
  samconfig.toml       # saved deploy args (so future deploys are just `sam deploy`)
  README.md            # you are here
```

---

## One-time setup (Windows / PowerShell)

You need an AWS account, a deploy identity and two CLIs. Deploys run as an **IAM Identity Center** user
with the `mg-deploy` permission set below. `aws sso login` gives the CLI credentials that expire on their
own, so no long-term access key is ever created (owner, TUN-113, 2026-11-15).

**Never create or use an access key for the root user**, the account's email sign-in. A root key can do
anything to the account, including its billing and closing it, and no policy can limit it. If
`aws sts get-caller-identity` shows an ARN ending in `:root`, follow
[Moving off a root access key](#moving-off-a-root-access-key).

### 1. Protect the root user
Sign in as the root user → the account menu (top right) → **Security credentials** →
**Multi-factor authentication (MFA)** → **Assign MFA device** (an authenticator app or a security key).

### 2. Create the deploy identity (IAM Identity Center)
In the AWS Console, with the region set to **us-east-1** (N. Virginia). IAM Identity Center is its own
service, not IAM: find it with the console's top search bar, or open
https://us-east-1.console.aws.amazon.com/singlesignon/home?region=us-east-1. On IAM's pages, and on the
root user's Security credentials, the region menu says **Global** and locks every region. Those services
have no region, so that is expected.
1. **IAM Identity Center → Enable.** Choose a **single-region instance** (us-east-1). Multi-region only
   copies sign-in to a second region, for when us-east-1 is down, and the stack lives in us-east-1
   anyway. It offers to enable AWS Organizations: accept. This account becomes
   the organization's management account. Organizations itself costs nothing, and nothing changes for
   the stack. One catch, from AWS: an account still on AWS's *free plan* moves to the paid plan when it
   creates an organization, which ends its free-plan credits.
2. **Settings → Authentication → Multi-factor authentication → Configure:** check that users are
   prompted for MFA *every time they sign in*, and that a user without a device must register one at
   sign-in. Both are the defaults.
3. **Users → Add user:** a username, and your email address (never commit it), with *Send an email to this
   user with password setup instructions*. Open the email, set a password, and register an authenticator
   app.
4. **Permission sets → Create permission set → Custom permission set → Inline policy:** paste
   [the `mg-deploy` policy](#the-mg-deploy-policy). Name it `mg-deploy` and leave the session duration
   at 1 hour: the CLI renews the credentials from your login.
5. **AWS accounts →** this account **→ Assign users or groups:** your user, then `mg-deploy`.
6. **Dashboard:** copy the **AWS access portal URL** (`https://d-…awsapps.com/start`) for step 4 below.

#### The `mg-deploy` policy
What deploying this stack needs, and what [the cost switch's commands](#the-cost-switch) and
`tools/gen-voice.mjs` need. `tests/backend-deploy-policy.test.mjs` checks it against `template.yaml`.
```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Sid": "Stacks", "Effect": "Allow", "Action": "cloudformation:*", "Resource": [
        "arn:aws:cloudformation:us-east-1:*:stack/music-garden/*",
        "arn:aws:cloudformation:us-east-1:*:stack/aws-sam-cli-managed-default/*",
        "arn:aws:cloudformation:us-east-1:*:changeSet/*" ] },
    { "Sid": "SamTransform", "Effect": "Allow", "Action": "cloudformation:CreateChangeSet",
      "Resource": "arn:aws:cloudformation:us-east-1:aws:transform/Serverless-2016-10-31" },
    { "Sid": "ReadOnlyLookups", "Effect": "Allow", "Resource": "*", "Action": [
        "cloudformation:ValidateTemplate", "cloudformation:GetTemplateSummary", "cloudformation:ListStacks",
        "iam:ListPolicies" ] },
    { "Sid": "SamBucket", "Effect": "Allow", "Action": "s3:*", "Resource": [
        "arn:aws:s3:::aws-sam-cli-managed-default-samclisourcebucket-*",
        "arn:aws:s3:::aws-sam-cli-managed-default-samclisourcebucket-*/*" ] },
    { "Sid": "FunctionRoles", "Effect": "Allow", "Resource": "arn:aws:iam::*:role/music-garden-*", "Action": [
        "iam:CreateRole", "iam:DeleteRole", "iam:GetRole", "iam:UpdateRole", "iam:UpdateAssumeRolePolicy",
        "iam:TagRole", "iam:UntagRole", "iam:ListRoleTags",
        "iam:PutRolePolicy", "iam:GetRolePolicy", "iam:DeleteRolePolicy", "iam:ListRolePolicies",
        "iam:ListAttachedRolePolicies", "iam:DetachRolePolicy" ] },
    { "Sid": "AttachOnlyLambdaLogging", "Effect": "Allow", "Action": "iam:AttachRolePolicy",
      "Resource": "arn:aws:iam::*:role/music-garden-*",
      "Condition": { "ArnEquals": {
        "iam:PolicyARN": "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole" } } },
    { "Sid": "PassRolesToLambdaOnly", "Effect": "Allow", "Action": "iam:PassRole",
      "Resource": "arn:aws:iam::*:role/music-garden-*",
      "Condition": { "StringEquals": { "iam:PassedToService": "lambda.amazonaws.com" } } },
    { "Sid": "Functions", "Effect": "Allow", "Action": "lambda:*", "Resource": [
        "arn:aws:lambda:us-east-1:*:function:music-garden-*",
        "arn:aws:lambda:us-east-1:*:function:music-garden-*:*" ] },
    { "Sid": "InvokeOnlyTheCostSwitch", "Effect": "Deny", "Action": "lambda:Invoke*", "NotResource": [
        "arn:aws:lambda:us-east-1:*:function:music-garden-cloud-switch",
        "arn:aws:lambda:us-east-1:*:function:music-garden-cloud-switch:*" ] },
    { "Sid": "TablesNotTheirData", "Effect": "Allow", "Resource": "arn:aws:dynamodb:us-east-1:*:table/music-garden-*",
      "Action": [
        "dynamodb:CreateTable", "dynamodb:UpdateTable", "dynamodb:DeleteTable", "dynamodb:DescribeTable",
        "dynamodb:DescribeTimeToLive", "dynamodb:UpdateTimeToLive",
        "dynamodb:DescribeContinuousBackups", "dynamodb:UpdateContinuousBackups",
        "dynamodb:DescribeContributorInsights", "dynamodb:DescribeKinesisStreamingDestination",
        "dynamodb:GetResourcePolicy", "dynamodb:TagResource", "dynamodb:UntagResource",
        "dynamodb:ListTagsOfResource" ] },
    { "Sid": "UserPoolsNotTheirUsers", "Effect": "Allow", "Resource": "arn:aws:cognito-idp:us-east-1:*:userpool/*",
      "Action": [
        "cognito-idp:DescribeUserPool", "cognito-idp:UpdateUserPool", "cognito-idp:DeleteUserPool",
        "cognito-idp:GetUserPoolMfaConfig", "cognito-idp:SetUserPoolMfaConfig",
        "cognito-idp:AddCustomAttributes",
        "cognito-idp:CreateUserPoolClient", "cognito-idp:DescribeUserPoolClient",
        "cognito-idp:UpdateUserPoolClient", "cognito-idp:DeleteUserPoolClient",
        "cognito-idp:TagResource", "cognito-idp:UntagResource", "cognito-idp:ListTagsForResource" ] },
    { "Sid": "NewUserPool", "Effect": "Allow", "Action": "cognito-idp:CreateUserPool", "Resource": "*",
      "Condition": { "StringEquals": { "aws:RequestedRegion": "us-east-1" } } },
    { "Sid": "HttpApis", "Effect": "Allow", "Resource": [
        "arn:aws:apigateway:us-east-1::/apis", "arn:aws:apigateway:us-east-1::/apis/*",
        "arn:aws:apigateway:us-east-1::/tags/*" ],
      "Action": [ "apigateway:GET", "apigateway:POST", "apigateway:PUT", "apigateway:PATCH",
        "apigateway:DELETE" ] },
    { "Sid": "Topics", "Effect": "Allow", "Action": "sns:*",
      "Resource": "arn:aws:sns:us-east-1:*:music-garden-*" },
    { "Sid": "Parameters", "Effect": "Allow", "Action": "ssm:*",
      "Resource": "arn:aws:ssm:us-east-1:*:parameter/music-garden/*" },
    { "Sid": "Budgets", "Effect": "Allow", "Resource": "arn:aws:budgets::*:budget/*", "Action": [
        "budgets:ViewBudget", "budgets:ModifyBudget",
        "budgets:TagResource", "budgets:UntagResource", "budgets:ListTagsForResource" ] },
    { "Sid": "VoiceClips", "Effect": "Allow", "Action": "polly:SynthesizeSpeech", "Resource": "*",
      "Condition": { "StringEquals": { "aws:RequestedRegion": "us-east-1" } } }
  ]
}
```
- **What it allows.** It covers this stack (`music-garden`) and SAM's bucket stack. It also covers
  anything named `music-garden-*` — roles, functions, tables (the sign-up counter's included) and
  topics — plus the `/music-garden/` parameters, all in us-east-1. Those grants go by **name**, not by
  stack: a resource with a matching name is covered even if it was made outside these stacks. Cognito user pools, HTTP APIs and budgets have
  random IDs that can't be matched by name, so those are allowed for any pool or API in us-east-1 and
  any budget. It also allows SAM's bucket (`aws-sam-cli-managed-default-samclisourcebucket-*`), a few
  read-only lookups, and Polly for the voice clips. IAM, S3 and Budgets are global services, so a region
  does not limit those grants. The account is `*` in the ARNs, so that this public file names no account
  ID. That reaches another account's resource only if that resource's own policy already lets this
  identity in.
- **What it does not.** No other service, so no EC2, which is the usual abuse of a leaked key. No IAM
  users or keys, and no billing or account settings: use the root user in the console for those. It
  cannot read or write table items, list or change Cognito users, or **invoke** any function but the
  cost switch. (Invoking `ProgressFn` or `SongsFn` directly would skip the API's sign-in check and read
  any player's progress.) A role can be passed only to Lambda, and the only managed policy it may attach
  is Lambda's basic logging policy.
- **Its limits.** It is still a deploy identity, so it can do destructive things to this stack. It can
  turn off deletion protection and delete the user pool or a table with every player in it. It can also
  create roles for this stack's functions and put inline policies on them. So someone holding its
  credentials could, on purpose, deploy code that reads players' data or runs with more power through a
  Lambda. A permissions boundary on the functions' roles would close the second gap. That is a template
  change, not made yet. What protects the account is that these credentials expire, and that the login
  needs your password and MFA.
- **A deploy refused with `AccessDenied`** names the action it lacks. That happens when `template.yaml`
  gains a new kind of resource, or CloudFormation starts calling a new API. Then:
  1. Read what happened: `aws cloudformation describe-stack-events --stack-name music-garden --max-items 30`.
  2. Sign in to the console as the root user, open **IAM Identity Center → Permission sets → `mg-deploy`
     → Inline policy**, add the action (scoped like its neighbours), and save. The permission set
     re-provisions to the account, which takes a minute.
  3. Check the stack's status: `aws cloudformation describe-stacks --stack-name music-garden --query "Stacks[0].StackStatus"`.
     If it is `UPDATE_ROLLBACK_FAILED`, the rollback also lacked a permission. Run
     `aws cloudformation continue-update-rollback --stack-name music-garden`, and wait until the status
     is `UPDATE_ROLLBACK_COMPLETE`. A new deploy cannot start before that.
  4. Deploy again. Add the action here too, in the same commit as the template change if there is one.

### 3. Install the AWS CLI v2
Download & run the MSI: https://awscli.amazonaws.com/AWSCLIV2.msi  — then in a **new** PowerShell:
```powershell
aws --version          # expect: aws-cli/2.x ...
```

### 4. Configure the CLI to sign in through IAM Identity Center
```powershell
aws configure sso
# SSO session name:          mg
# SSO start URL:             <your AWS access portal URL, from step 2>
# SSO region:                us-east-1
# SSO registration scopes:   sso:account:access      (the default)
#   a browser opens: allow it; with one account and one permission set, both are picked for you
# Default client Region:     us-east-1
# CLI default output format: json
# Profile name:              mg-deploy
[Environment]::SetEnvironmentVariable("AWS_PROFILE", "mg-deploy", "User")   # programs started from now on
$env:AWS_PROFILE = "mg-deploy"                                               # and this shell
```
A user variable reaches only programs started after it is set. Close and reopen Windows Terminal, VS Code
and any other app you open shells from: a new tab in an old window keeps the old environment. Then, in a
PowerShell from a freshly opened app:
```powershell
aws sso login                   # the browser: your password and MFA
aws sts get-caller-identity     # Arn: …:assumed-role/AWSReservedSSO_mg-deploy_…/<you> — never one ending in :root
```
`sam`, `aws` and `node tools/gen-voice.mjs` all use this profile. The login lasts about 8 hours. After
that, a command says the token or SSO session has expired: run `aws sso login` again. `~/.aws/config`
holds the portal URL, the account ID and the role name. `~/.aws/sso/cache` and `~/.aws/cli/cache` hold
the login token and temporary credentials until they expire. No long-term access key is involved.

### 5. Install the AWS SAM CLI
Download & run the MSI: https://github.com/aws/aws-sam-cli/releases/latest/download/AWS_SAM_CLI_64_PY3.msi — then in a **new** PowerShell:
```powershell
sam --version          # expect: SAM CLI, version 1.x
```
*(No Docker needed — these Lambdas have no dependencies; the AWS SDK is provided by the Node.js 24 runtime, `nodejs24.x`.)*

### Moving off a root access key
Follow these steps on a machine whose CLI signs in with the root user's key. Keep this order: the root key
is **deleted only after a real deploy has worked as `mg-deploy`** (owner, TUN-113, 2026-11-15).
1. Do steps 1, 2 and 4 above. Leave the root key in `~/.aws/credentials` for now: `AWS_PROFILE` makes
   the CLI use `mg-deploy` instead. **Key variables override `AWS_PROFILE`**, though, so make sure none
   is set in any scope. This lists any that are:
   ```powershell
   foreach ($s in "Process","User","Machine") { foreach ($v in "AWS_ACCESS_KEY_ID","AWS_SECRET_ACCESS_KEY","AWS_SESSION_TOKEN") {
     if ([Environment]::GetEnvironmentVariable($v, $s)) { "$s $v is set" } } }
   ```
   Clear each one it lists, with `[Environment]::SetEnvironmentVariable("<name>", $null, "<scope>")`.
   `Machine` needs an administrator PowerShell. Then reopen your terminal apps, as step 4 says.
2. In the shell you will deploy from, run `aws sts get-caller-identity`. It must show
   `AWSReservedSSO_mg-deploy`, not `:root`.
3. **A real deploy as `mg-deploy`, with nothing changed.** TUN-88's template was deployed with the root
   key on 2026-11-15, so `main` as it stands would say *No changes to deploy*, which proves only that
   the identity can read the stack and make a change set. Instead, upload the same code under a new S3
   prefix, so every function's code location changes and CloudFormation really updates the functions.
   From `backend/`, on an up-to-date `main`, run [Future deploys](#future-deploys)' commands with one
   change, the last `sam deploy`:
   ```powershell
   sam build; sam deploy --confirm-changeset --s3-prefix music-garden/mg-deploy-check-1
   ```
   Use a prefix never used before. Don't save it in `samconfig.toml`: passing it on the command line
   doesn't. Expect `Modify` on the four functions, and rows that follow from them (`UserPool`, `Api`,
   permissions). Check the `Replacement` column as usual, answer `y`, and run the cost switch's status
   command again afterwards, as that section says.
   - **What it proves:** `mg-deploy` can upload to SAM's bucket, create and run a change set, update
     the functions' code, and invoke the cost switch. **What it doesn't:** the rows that only follow
     from the functions may not call their service at all. Creating or deleting resources, such as a
     role or a table, and a rollback, are not tested. They show up only when a deploy needs them, and
     the root user's console sign-in is how to repair a refusal
     ([the policy section](#the-mg-deploy-policy)).
   - The next ordinary `sam deploy` goes back to `samconfig.toml`'s prefix, so it shows the functions
     as `Modify` once more. That is expected.
   - If the change set shows no function rows, stop: do step 4, and wait for step 5.
4. **Deactivate the root key:** as the root user, **Security credentials → Access keys →** the key **→
   Actions → Deactivate**. A deactivated key no longer works.
5. **Only if step 3 did not deploy:** the first real deploy as `mg-deploy` is the next one that changes
   `template.yaml` or `src/`. If it fails with `AccessDenied`, fix the policy as
   [its section](#the-mg-deploy-policy) says, including a failed rollback. Do not turn the root key back
   on.
6. Once a real deploy (step 3 or step 5) has succeeded as `mg-deploy`, **delete the root key:**
   **Security credentials → Access keys →** the key **→ Actions → Delete**. It should no longer be
   listed.
7. **Remove every copy from the machine.** Note the deleted key's ID: it starts `AKIA`, and the console
   showed it. Open `~/.aws/credentials` (`notepad $HOME\.aws\credentials`) and remove each profile
   holding that ID, usually `[default]`, keeping any other profile. Check that `~/.aws/config` holds no
   `aws_access_key_id`, and run the variable check from step 1 again. Then search the likely places for
   the ID, hidden files included. These are: all of `~/.aws` (backups like `credentials.bak` too), any
   credential or config file an `AWS_SHARED_CREDENTIALS_FILE` or `AWS_CONFIG_FILE` variable points to, the
   files directly in your home folder (`.bash_history`, `.env`…), Downloads, Desktop and Documents (a
   `rootkey.csv` download), and PowerShell's history:
   ```powershell
   $id = "<the key ID>"
   $files = foreach ($v in "AWS_SHARED_CREDENTIALS_FILE","AWS_CONFIG_FILE") { foreach ($s in "Process","User","Machine") {
     [Environment]::GetEnvironmentVariable($v, $s) } }
   $places = @("$HOME\.aws", "$HOME\Downloads", "$HOME\Desktop", "$HOME\Documents",
     (Split-Path (Get-PSReadLineOption).HistorySavePath)) + $files | Where-Object { $_ }
   $places | Where-Object { -not (Test-Path -LiteralPath $_) } | ForEach-Object { "not found, look by hand: $_" }
   $found = @(Get-ChildItem -LiteralPath ($places | Where-Object { Test-Path -LiteralPath $_ }) -Recurse -File -Force `
       -ErrorAction SilentlyContinue -ErrorVariable unread) +
     @(Get-ChildItem -LiteralPath $HOME -File -Force) | Select-String -SimpleMatch $id -List
   $found | Select-Object Path
   $unread | ForEach-Object { "could not read: $($_.TargetObject)" }
   ```
   (`-LiteralPath` reads a path like `C:\AWS\[work]\credentials` as written, not as a wildcard.)
   For each file it lists, **remove the whole root credential, not just the line with the ID.** That
   means the key ID line, the secret access key next to it (`aws_secret_access_key`,
   `AWS_SECRET_ACCESS_KEY`, or the CSV's second column), and any session token. In `~/.aws/credentials`
   that is the whole profile block. In a history file, remove every command that set or pasted either
   value. Keep every other credential and profile in the same file. Delete the whole file only when it
   is the key's own download, like `rootkey.csv`. Look by hand at anything it could not read or could
   not find. **This is a partial search:** it does not look in other folders, password managers, notes
   apps or cloud drives, so think of anywhere else you may have pasted the key. A deleted key no longer
   works, but it should not be lying around. Leave alone the Polly-only key that `.claude/gpt/ask.sh` loads from
   `~/.codex/tunegarden-aws.env`: it is a different key.

---

## Deploy

```powershell
cd backend   # from the repo root
sam build
sam deploy --guided
```

`--guided` will prompt — sensible answers:
- **Stack Name:** `music-garden`
- **AWS Region:** `us-east-1`. The [`mg-deploy` policy](#the-mg-deploy-policy) allows only us-east-1, so another region means changing the policy too.
- **Confirm changes before deploy:** `N`
- **Allow SAM CLI IAM role creation:** `Y`  ← required (the app needs IAM roles)
- **Disable rollback:** `N`
- **ProgressFn / PreSignUpFn may not have authorization defined — OK?:** `Y` (the API itself is JWT-protected; this prompt is about the Lambda, which is fine)
- **Save arguments to configuration file:** `Y` (writes `samconfig.toml` so future deploys are just `sam deploy`)
- **BudgetEmail:** your address for the cost alerts (see [Limits and budget](#limits-and-budget)). It is a `NoEcho` parameter, which current SAM leaves out when it saves `samconfig.toml` — but **check `samconfig.toml` holds no address before committing**: the repository is public. The stack keeps the value, so later deploys don't need it.

When it finishes it prints **Outputs**. You'll see four values:

```
Region            us-east-1
UserPoolId        us-east-1_XXXXXXXXX
UserPoolClientId  xxxxxxxxxxxxxxxxxxxxxxxxxx
ApiUrl            https://xxxxxxxxxx.execute-api.us-east-1.amazonaws.com
```

Those four values are *public* identifiers (the kind that ship inside any web app), safe to commit — unlike your AWS sign-in, which stays on your machine. They're already wired into the client (the `AUTH` object in `js/cloud.js`); if you ever recreate the stack, update `AUTH` with the new outputs.

---

## Future deploys
After any change to `template.yaml` or `src/`. **First ask the [cost switch](#the-cost-switch) for its
status** (once TUN-87 is deployed). **Deploy only if the command prints no `"FunctionError"` and
`status.json` says `"cloud": "on"`.** `"off"`, `"mixed"` (a partial switch, or a setting it could not
read), a `FunctionError` or no answer all mean stop — see *Deploying while it is off* there.
```powershell
cd backend   # from the repo root
aws lambda invoke --function-name music-garden-cloud-switch --payload fileb://events/switch-status.json status.json; type status.json
sam validate --lint
sam build; sam deploy --confirm-changeset
aws lambda invoke --function-name music-garden-cloud-switch --payload fileb://events/switch-status.json status.json; type status.json
```
The last line asks again after the deploy: it should still say `"cloud": "on"`.
`--confirm-changeset` shows the change set and waits for `y`. **Read its `Replacement` column first:** a
`True` on `UserPool`, `UserPoolClient`, `ProgressTable` or `SongsTable` means CloudFormation wants a new
one. The pool's and tables' `UpdateReplacePolicy: Retain` keeps the old one and its data, but the app
would then point at an empty new one; a new client would have a new client id, which `js/cloud.js` does
not know, so every page's sign-in would break — answer `n` and fix the template instead. A `Conditional`
on any of the four that the table below does not explain is a stop too.

**Rows that are normal even when `src/` is unchanged** (seen at TUN-76's and TUN-83's deploys,
2026-11-14; the reasons are CloudFormation's own, from `aws cloudformation describe-change-set`):

| Resource | Action / Replacement | Why |
|---|---|---|
| `PreSignUpFn`, `ProgressFn`, `SongsFn` | Modify / `False` | the built code's upload key changed (`Code`, never recreated). SAM names the upload by a checksum of the built files' names and contents, not their timestamps (checked in SAM CLI 1.162, TUN-113), so this row means the built files differed from the last deploy's |
| `UserPool` | Modify / `False` | its sign-up trigger (`LambdaConfig`) refers to `PreSignUpFn`'s ARN |
| `PreSignUpPermission` | Modify / `Conditional` | its `SourceArn` refers to `UserPool`'s ARN. It would be recreated only if the pool were replaced, and the pool is not |
| `CloudSwitchFn` | Modify / `False` | like the other functions, its code's upload key changed (seen with `CloudSwitchFn` added, TUN-113, 2026-11-17) |
| `CloudSwitchFnRole` | Modify / `False` | its policy names `ProgressFn`'s, `SongsFn`'s and `PreSignUpFn`'s ARNs, which stay the same |
| `CloudSwitchAlarmSubscription` | Modify / `Conditional` | its `Endpoint` is `CloudSwitchFn`'s ARN, which keeps its fixed name, so it is not recreated |
| `Api` | Modify / `False` | its route definitions (`Body`) refer to `SongsFn`'s and `ProgressFn`'s ARNs, so it shows whenever those functions change. Their ARNs stay the same |

To see why any row is there, read the pending change set before answering:
`aws cloudformation describe-change-set --stack-name music-garden --change-set-name <name>`.
Each row's `Details` name the property and what caused it. `aws cloudformation list-change-sets
--stack-name music-garden` gives the name.

The stop rule: `True` in the `Replacement` column on `UserPool`, `UserPoolClient`, `ProgressTable` or
`SongsTable`; a **Remove** or an **Add** of any of the four (a resource renamed in the template is removed
and added, which `Replacement` does not show); or a `Conditional` on one of them that this section does not
explain — any of these means answer `n`. Read every other `Conditional` row's `Details` too: the table
above says why the usual ones are there, and anything else is a question before a `y`. The table is what
past deploys showed, not a promise: a row it does not list is read, not waved through.

**Before and after any deploy that touches the pool, the client or a table**, list the four protected
resources' physical ids, and compare:
`aws cloudformation describe-stack-resources --stack-name music-garden --query "StackResources[?contains(['UserPool','UserPoolClient','ProgressTable','SongsTable'], LogicalResourceId)].[LogicalResourceId,PhysicalResourceId,ResourceStatus]"`.
After the deploy the four ids must be the ones you noted before (the pool is `us-east-1_Ikzq1qoTI`; the
client id is the one in `js/cloud.js`'s `AUTH`), and `aws cloudformation describe-stacks --stack-name
music-garden --query "Stacks[0].StackStatus"` should say `UPDATE_COMPLETE`. A changed id is a stop: the
game points at the old resource. **An `UPDATE_ROLLBACK_COMPLETE` does not by itself prove nothing changed**
(a rollback can skip resources): read the stack's events (`aws cloudformation describe-stack-events
--stack-name music-garden --max-items 40`), check the four ids again, and read back the settings the deploy
was changing (for TUN-93, step 1 below) before deciding anything.

**The first deploy after TUN-93** ([What an account may hold](#what-an-account-may-hold)). Expect, besides
the usual rows above: `UserPool` Modify / `False` (its `AccountRecoverySetting`, now `admin_only`), and
**`UserPoolClient` Modify / `False`** (its new `ReadAttributes` and `WriteAttributes`) — a row not seen at
earlier deploys. Nothing should be added, removed or replaced; the stop rule above holds as written.

**Before deploying, close every tunegarden.game tab signed in to one of your accounts, and don't open the
live site signed in until the merge's Cloudflare build is live.** Until then the live site is the old page,
and against the new backend an old signed-in page goes wrong two ways: its saves are refused (it still sends
the player's name), and its next pull — at a sign-in or a reload — gets a copy with no name and stores it,
**erasing that device's name**. Only your own test accounts exist, so closing their tabs is the whole
transition. A guest's page never pulls or saves, so the gap does not touch guests. The old page's sign-up
form is refused for a typed name that is not a garden name (it says the garden isn't taking new accounts)
and for an email (it may show Cognito's own text); a typed name that happens to be a valid garden name,
with no email, is accepted — the trigger checks the name, not which page sent it.

**Deploy the backend before merging the client**, then check it, in this order:
1. Read the client back: `aws cognito-idp describe-user-pool-client --user-pool-id us-east-1_Ikzq1qoTI
   --client-id <UserPoolClientId>` shows `"ReadAttributes": ["updated_at"]` and `"WriteAttributes":
   ["updated_at"]`; `aws cognito-idp describe-user-pool --user-pool-id us-east-1_Ikzq1qoTI` shows
   `AccountRecoverySetting` with `admin_only` alone; and the four protected ids are the ones you noted (above).
   If Cognito refused the lists, the deploy rolled back: check as above that it left the old settings and the
   same four ids, and the change goes back to the ticket.
2. On the PR's **branch preview**: Home → *Create account* → roll a name → *Make my garden* → tick *I've
   kept my card* → *Go to my garden*. The account is made and signed in; the card then says "Your account
   is made, but your garden isn't in the cloud yet" — **expected on a preview**, whose origin the API's
   CORS refuses. Sign out, and sign in with the card's name and words typed in capitals with extra
   spaces: it signs in (and then says the cloud is resting, for the same reason). The preview proves
   Cognito, never the API.
3. The API and the attribute permissions, from your own terminal (keep the words and the tokens out of
   anything you share or paste; record only the outcomes). `aws cognito-idp initiate-auth --no-sign-request
   --auth-flow USER_PASSWORD_AUTH --client-id <UserPoolClientId> --auth-parameters
   USERNAME=<name>,PASSWORD=<password>` gives an `IdToken` and an `AccessToken`. Do it for **one of your
   old test accounts** (its old name and password) **and** for the new test account (its garden name and
   `word-word-word-word`):
   - The old account's fresh `IdToken`, decoded privately (its middle part is base64 JSON): no `email`,
     `phone_number`, `name` or any other personal attribute — `updated_at` may be there, the one attribute
     the client may read — and `sub`, `iss` and `aud` still there.
   - With each account's `IdToken`: `curl.exe -s -i https://xush1pnxc7.execute-api.us-east-1.amazonaws.com/progress
     -H "Authorization: Bearer <IdToken>"` answers `200` (no `Origin`, so CORS is not involved): the
     authorizer accepts tokens from the client as it now is.
   - With the new account's `AccessToken`: `aws cognito-idp update-user-attributes --no-sign-request
     --access-token <AccessToken> --user-attributes Name=email,Value=test@example.com` is refused
     (`NotAuthorizedException`), and the same for `phone_number` (`+15555550100`), `name` (`Test`) and
     `preferred_username` (`test`) — valid values, so only the permission refuses them.
4. Optionally, whether a taken name counts against the day: at a quiet moment (no one else signing up),
   note today's row in `music-garden-signup-count` with an identity that can read the table — the DynamoDB
   console, as in TUN-88's check below; `mg-deploy` cannot read items — then `aws cognito-idp sign-up
   --no-sign-request --client-id <UserPoolClientId> --username <the test account's name> --password
   anything-at-all-here`. It answers `UsernameExistsException`; if `signups` rose by one, Cognito runs
   the trigger before it checks the name, and every taken name a child meets uses one of the day's 100.
5. The refusals, from the CLI the same way: `--username kid-test` → `PreSignUp failed with error
   signup-not-garden-name.`; a garden name with `--user-attributes Name=email,Value=test@example.com` →
   refused, by the trigger (`signup-has-attributes`) or by the client's attribute permissions
   (`NotAuthorizedException`). Neither makes a user.
Then merge, and once the merge's Cloudflare build is live, reload any tunegarden.game tab before signing in.

**The first deploy after TUN-82** adds the `BudgetEmail` parameter, which has no default, so pass it once
on the command line — never in `samconfig.toml`, which is public:
```powershell
sam deploy --confirm-changeset --parameter-overrides BudgetEmail=you@example.com
```
Later `sam deploy`s reuse the stored value (SAM asks CloudFormation for the previous value of any
parameter it isn't given). Then **verify the address**: AWS Budgets emails a verification link (from an
`@aws.com` sender; it expires after 12 hours). Open it while signed in to this AWS account, then check the
budget's detail page (Billing and Cost Management → Budgets) shows the address as **Active**. *Pending* or
*Inactive* means no alerts will arrive — use *Resend verification* or *Send Notification* there. An
address already verified in this account through another AWS service shows Active at once.

**The first deploy after TUN-88** (the [daily sign-up limit](#the-daily-sign-up-limit)) shows, besides
the usual rows above: `SignUpCountTable` **Add**; `PreSignUpFn` Modify / `False` (its code and its new
environment) and `PreSignUpFnRole` Modify / `False` (its new `UpdateItem` permission) — the role SAM
generated for it, kept, not replaced. Nothing else is new; the stop rule is unchanged. Then check it. The
backend deploys before the client, so until TUN-88's PR is merged, https://tunegarden.game still shows
TUN-87's message for every refusal: check the message on the PR's branch preview (sign-up talks to Cognito
directly, so it works there; only the API's cloud sync fails on a preview), and on the live site after the
merge.
1. In the DynamoDB console, `music-garden-signup-count` → Explore items: note today's UTC row's `signups`
   (no row means 0). Make an account. It works as before, and `signups` is one higher.
2. Set `DAILY_SIGNUP_LIMIT` in the console to that count (*In a hurry*, in the limit's section) and wait for
   **Successful**. Signed out, try to make another account: "the garden is full" message, the game plays on
   as a guest, and no new user appears in the pool.
3. Put `DAILY_SIGNUP_LIMIT` back to `100`, wait for **Successful**, and check the value.

## Tear down (if you ever want to remove everything)
```powershell
sam delete --stack-name music-garden
```
Since TUN-82 this **leaves the user pool and both players' tables behind**, with every account and song:
they have `DeletionPolicy: Retain`. (The sign-up count table, TUN-88, is deleted with the stack: it holds
nothing worth keeping.) To really remove them, switch off deletion protection in the console
(Cognito → the pool → Settings; DynamoDB → each table → Additional settings), then delete them by hand.

## Limits and budget

Set in `template.yaml` by TUN-82. The cost arithmetic — every route used flat out for a month, at AWS's
list prices — is in `reviews/TUN-82-throttle-budget-data-protection.md`.

**API throttle.** Each route has a rate limit (requests per second) and a burst, shared by **every**
caller — HTTP APIs have no per-user limits — so the API's nominal steady-state rate is the sum, 5
requests a second. AWS applies throttles **best-effort**: bursts and other factors can briefly exceed
them, so treat the numbers as targets, not a guaranteed ceiling.

| Route | Rate/s | Burst | Why |
|---|---|---|---|
| `PUT /progress` | 2 | 10 | every save, 900 ms after the player's last change: the busiest route |
| `GET /progress` | 1 | 5 | once per sign-in or page load, and before each try at an account's first save (TUN-122) |
| `GET /songs/{id}` | 1 | 5 | every opened cloud share link; needs no account |
| `POST /songs`, `GET /songs`, `PUT /songs/{id}`, `DELETE /songs/{id}` | 0.25 each | 2 | sharing a big song, the Melodies list, deleting: rare |
| any route added later | 0.25 | 2 | `DefaultRouteSettings` on `Api` |

Over a limit, API Gateway answers `429 Too Many Requests` without calling the Lambda. When a third call
reaches a function while two are still running (its reserved concurrency), Lambda refuses it and API
Gateway answers `503 Service Unavailable`. The game treats both like any failed call — and like the
[cost switch](#the-cost-switch) being off, which it cannot tell apart — with no automatic retry. Since
TUN-87 every such failure says one calm thing, "the cloud is resting" (`CLOUD_RESTING` in `js/cloud.js`):

- A progress save that fails sends nothing more until the next save, which sends the whole progress
  again. Until a save succeeds, the signed-in panel stops saying "progress syncs across your devices"
  and says "☁️ the cloud is resting just now. What you play is kept on this device, and goes up with
  your next save after it wakes, while this page stays open. Opening the game again after it wakes
  brings your cloud garden back in its place." Any failed or successful cloud call — songs included —
  moves this line; the newest call to start wins.
- An account's **first** save (TUN-122) is made one attempt at a time (`firstSave` in `js/cloud.js`), and every
  attempt reads the cloud before it sends, until one is known to have arrived. A save that comes while an attempt is
  out waits for it, and brings at most one more. An attempt gives up after 20 seconds without an answer. When the read
  fails, nothing is sent and the next save tries again; until one arrives the panel says instead that the garden "may
  not be in the cloud yet". What the read finds decides the rest, and this device's garden is replaced in none of
  these cases: nothing there → this garden goes up; a garden this device sent → saved; **another garden** → nothing is
  sent, now or later, and Home offers *Open the cloud garden*; something the game can't restore → nothing is sent, as
  for a refused row below.
- A **load** that answers `null` replaces nothing and sends nothing: the panel says the garden isn't in the cloud yet
  and offers *Use this device's garden* (`DESIGN.md` § 11b). A press of either button that can't be carried out — no
  answer, offline, an error — sends nothing and gives no later save the right to: the button stays, to press again.
- **What this can't rule out:** a save whose connection broke may still reach the cloud later, after a newer one. While
  its answer is still awaited, no other first save of that account is sent from that tab; once the browser reports it
  failed, the game can't know. Only a check on the server could (TUN-177).
- A failed progress load at sign-in or page load — or a 200 that is neither `null` nor progress, or old
  progress with a field the game can't restore (TUN-159: `restoreProblem` in `js/cloud.js` lists them, a
  level that isn't a whole number from 0 to 200 among them; `checkProgress` refuses most of them on a `PUT`,
  so mostly rows stored before it hold one, but not all: a tempo of 96.5 passes it. **Existing cloud gardens
  with a tempo that isn't a whole number stay refused: a known cost the owner accepted (D18).** A mixer gain is
  not refused for being between the sliders' whole percents: any number from 0 to 2, as `checkProgress` takes
  it, loads and is kept exactly) — leaves the cloud copy alone (TUN-106). Such a row is
  refused, never repaired, and its field goes to the console. Nothing is pushed until a later load
  succeeds, the player plays on this device's progress, and the panel says "☁️ the cloud is resting just
  now. Your cloud garden is safe there, and what you play now is kept on this device. When the cloud
  wakes, reloading brings your cloud garden back in its place." The next page load or sign-in tries
  again; one that finds a garden it can restore replaces this device's progress with it. A refused
  row is refused again on every load, so for it the panel's promise doesn't hold until the row is
  repaired.
- The game no longer uploads a tempo its loads refuse (TUN-159, D18). Start-up turns this device's own
  stored tempo into the whole number its Tempo slider plays (96.5 is saved as 97: it already played at 97).
  A garden loaded from an older row can still hold a tempo kept as text (`"96"`) or `null`, which
  `checkProgress` refuses, so `cloudPush` checks the copy it is about to send: a tempo that isn't a whole
  number from 40 to 180 sends nothing. That isn't an outage: the panel says "your garden is kept on this
  device for now: its tempo can't go up to the cloud as it is. Move the Tempo slider, and the game tries
  again.", writes stay on, and the sign-up card says the same with Done instead of Try again. The panel's
  line has one rule (TUN-167): the signed-in row shows it exactly when this tab may write the cloud copy and
  the garden's tempo, as it is now, is one the cloud can't take back (a sign-in form has no such row, and
  stays up until its sign-in's outcome is known). `renderAuth` works that out each time it draws, and
  the save that corrects the tempo redraws an open Home, so nothing the upload still waits for — its short
  delay, a sign-in lookup that stalls — keeps the line up. The upload's check runs before the offline answer;
  a save that then fails or can't be sent says the cloud is resting, as above.
- A loaded garden's own tempo ends a famous tune's borrowed tempo from before the load (TUN-164, built with
  TUN-159 on the owner's D19), so the next settings save keeps the garden's tempo.
- Sharing a big song: "☁️ The cloud is resting just now — try sharing this song again later." A
  `413` or `409` from `POST /songs` is the cloud answering, so it has its own line instead and counts as
  an answer under the rule above — it never sets the panel to resting, and clears it like any success
  (TUN-111): "🌱 This song is too big to share, even from the cloud — try a shorter one."
  and "☁️ Your cloud is full — delete a song under ☁️ In the cloud in the 🎵 Jukebox to make room." A
  sign-in lookup that throws before the share starts is the cloud not reached too: the resting line,
  and the cloud is marked resting like any failed call; only a lookup that finds no one asks the
  player to sign in (TUN-145). Loading
  or deleting one from Melodies: "☁️ The cloud is resting just now — try again later." A Melodies list
  that cannot be loaded says the cloud is resting and the songs are safe; only a list that loads empty
  says "Nothing here yet…" (TUN-107's fix, taken into TUN-87).
- A friend's `#song=` link: "☁️ The cloud is resting just now, so this song can't open yet. Try the
  link again later." Only the API's own `404 {"error":"not found"}` says "⚠️ That song link didn't
  work — it may have been deleted." — a switched-off API answers 404 too, with API Gateway's body.
- Making an account when Cognito cannot run the sign-up trigger (the switch is off, or the trigger
  failed): "🌱 The garden isn't taking new accounts just now. Keep playing as a guest — your garden is
  saved on this device — and try again another day." Cognito's own text, which the game no longer shows, is
  "PreSignUp invocation failed due to error TooManyRequestsException." (measured with the switch off,
  2026-11-15). The day's sign-up limit has a message of its own ([The daily sign-up
  limit](#the-daily-sign-up-limit)).

To change a limit, edit `RouteSettings` on the route's event in `template.yaml`, update the sum in the
comment on `Api`, this table and `tests/backend-template.test.mjs`, and redo the arithmetic. The
arithmetic is a set of saturated-rate *scenarios*, not an upper bound: with today's payload sizes even 5
requests a second costs far more than $30 a month. The throttle slows how fast money can go; the budget
email and the [cost switch](#the-cost-switch) bound the month.

**Measured after the first deploy (2026-11-14).** The live stage held exactly the configured limits.
Under a real burst they were looser than configured:

| Test | Result |
|---|---|
| One client, sequential calls to `GET /songs/{id}` (limit 1/s, burst 5) at 5.9/s for 10 s | 50 × `404`, only 10 × `429`: about 4.9/s got through |
| 20 simultaneous calls to `GET /songs/{id}` | 15 refused with `503` by the concurrency cap, not `429` |
| Up to 60 simultaneous unauthenticated calls to `GET /progress` | all `401` from the JWT authorizer, none throttled; these run no Lambda |

So at these low rates the throttle is a rough brake, and the hard limit is the reserved
concurrency. With ~100–200 ms calls, 2 in flight still allows on the order of 10–20 calls a second
per function. TUN-102 rehearses the cost cap against production with these numbers in mind.

**Reserved concurrency.** `Globals` reserves 2 concurrent executions for each of the three functions
(6 of the account's 1,000; Lambda keeps 100 unreserved). It caps what reaches a function whatever the
API does, and guarantees the game's functions can run if something else in the account is busy. Change
`ReservedConcurrentExecutions` in `Globals`. Never set it to `0` by hand — that switches the functions
off, which is the [cost switch](#the-cost-switch)'s job. (`CloudSwitchFn` itself reserves 1, so two
switch commands never run at once.)

**Budget.** `MonthlyBudget` is an AWS Budget of **$30 a month for the whole AWS account** — it has no
cost filters, so anything else in the account counts too. It emails `BudgetEmail` when actual spend
passes 50 %, 80 % and 100 %, and when AWS forecasts the month will pass 100 %. At 100 % actual it also
trips the [cost switch](#the-cost-switch). Budget alerts with email
are free. Billing data lags by hours, so an alert is a warning, not a stop. Alerts only reach an address
the budget shows as **Active** (see the verification step under [Future deploys](#future-deploys)).
Change the amount in `BudgetLimit`. Change the address with
`sam deploy --confirm-changeset --parameter-overrides BudgetEmail=new@example.com`: a new address
**replaces** the budget (CloudFormation creates the new one, then deletes the old), which is why the
budget has no fixed name — CloudFormation generates one, so look for it on the Budgets page by its
$30.00 amount. Verify the new address the same way.

**Data protection.** The user pool and both players' tables (progress and songs) have `DeletionPolicy: Retain` and
`UpdateReplacePolicy: Retain` (kept if the stack is deleted or a change would replace them) and AWS's
own deletion protection. Both tables have point-in-time recovery: DynamoDB can restore either table to
any second of the last 35 days, into a new table (console → the table → Backups → Restore). It costs
$0.20 per GB-month — cents at this size.

## The cost switch

Set in `template.yaml` by TUN-87; the design, the AWS facts it rests on and the overshoot arithmetic are
in `reviews/TUN-87-cloud-switch.md`. The throttle is the real cap; this is the backstop.

**What trips it.** When the month's **actual** spend passes $30, `MonthlyBudget`'s 100 % alert posts to
the SNS topic `CloudSwitchAlarmTopic`, which runs `music-garden-cloud-switch` (`CloudSwitchFn`,
`src/cloud-switch.mjs`). Any message on that topic means **off** — a message can never switch the cloud
on. Only AWS Budgets (and identities in this account allowed to publish, like `mg-deploy`) can publish there. When you switch back
on, the switch records the time in the SSM parameter `/music-garden/cloud-switch/on-at`
(`CloudSwitchState`); a trip message **published before that time** is ignored, and emailed about — Lambda
and SNS can deliver a message again, even hours later, and it must not undo your switch-on. A trip
published after it, however late it arrives, switches off. Nothing is running while it waits: it costs
nothing.

**What it does.** It sets `ProgressFn`, `SongsFn` and `PreSignUpFn` to reserved concurrency **0** — no
Lambda runs, no DynamoDB read or write, and Cognito cannot run the sign-up trigger, so **no new accounts**
— and **disables the API's default endpoint**, so calls stop at API Gateway before any route,
authorizer or throttle. It reads all four back, then emails `BudgetEmail` (through
`CloudSwitchNoticeTopic`) what tripped it and what each setting now is. A step that fails or hangs does
not stop the others — at its deadline (10 seconds) its AWS call is cancelled, retries and all, and the
switch waits up to 2 seconds more for it to settle before reading every setting back. Cancelling only
stops the switch's side: a request AWS had already received may still apply — possibly after the
read-back, or even after a later command (not seen, and not ruled out by AWS's documentation; the owner's
call in TUN-87's review record). Any step that failed or timed out makes the email say "NOT COMPLETE",
with the command to run again, and an automatic trip is retried twice. **A minute after any on or off,
ask for the status once more**: it should say what you asked for — if not, run the command again. It **never switches back on by itself** — not at the start of a month
either.

**What players see.** The game plays on as for a guest: levels, the Studio, local saves, `#s=` links.
Existing players can still sign in (sign-in never runs the sign-up trigger), and every cloud call fails
calmly — "the cloud is resting" (the list under [Limits and budget](#limits-and-budget)): nothing claims
"syncs across your devices", no song is called deleted, nothing is pushed over the cloud copy (TUN-106).
**What a player plays while it is off stays on their device**, and the first load after you switch on
replaces it with their cloud copy, when they have one — the messages say so. An account with none yet keeps
this device's garden and is asked first (TUN-122).

**What it cannot stop.** API Gateway's charge for the calls it refuses, if refused calls are billed
($1.00 per million; TUN-102 measures it), existing players' sign-ins (Cognito) and the monthly-active-user
charges they bring (TUN-88's review record), storage and backups,
anything else in the account, and the hours of spend before the budget notices — billing data reaches
Budgets hours late. The review record has the scenarios.

**Commands.** Run from `backend/` in the repository; the payload files are in `events/`, so no shell
quoting matters. Each prints `"StatusCode": 200`; **if it also prints `"FunctionError"`, it did not
fully work** — open the `.json` file it wrote to see which setting did not take, and run it again.

| To | Run |
|---|---|
| Switch back **on** | `aws lambda invoke --function-name music-garden-cloud-switch --payload fileb://events/switch-on.json on.json` |
| See the **status** (`"cloud": "on"`, `"off"` or `"mixed"`) | `aws lambda invoke --function-name music-garden-cloud-switch --payload fileb://events/switch-status.json status.json` |
| Switch **off** by hand | `aws lambda invoke --function-name music-garden-cloud-switch --payload fileb://events/switch-off.json off.json` |
| **Rehearse** the trip, through the real SNS path | `aws sns publish --topic-arn <CloudSwitchAlarmTopicArn> --message rehearsal` |

`<CloudSwitchAlarmTopicArn>` is a stack output (`sam list stack-outputs --stack-name music-garden`).
`on.json`, `status.json` and `off.json` are gitignored.

**Before switching back on**, look at the month's spend (Billing and Cost Management → Budgets).
**The budget alerts once per budget per month**: if this month's $30 alert has already fired (not a
rehearsal — that does not use it up), switching on while the month is still over $30 means the switch
will not trip again until next month — only the throttle stands in the way.

**Deploying while it is off.** Don't. A `sam deploy` may or may not switch the functions or the endpoint
back on (CloudFormation compares templates, not live settings; not yet measured — TUN-102 can), and
nothing can hold them off during the deploy itself. So [Future deploys](#future-deploys) starts with the
**status** command. If a deploy can't wait — the switch itself needs fixing — deploy, then at once run
the **off** command and **status** again; the functions may have run for the minutes in between.
A change to the `CloudSwitchState` resource resets the recorded switch-on time to `never`; that is
harmless unless an old trip message is delivered again afterwards.

**Setting it up — the first deploy after TUN-87:**
1. Look at the month's spend first. The deploy **replaces** the budget (its notifications change), and a
   new budget already over $30 notifies at its first check — the switch would trip right after the deploy.
2. `sam build; sam deploy --confirm-changeset`. New in the change set: `CloudSwitchAlarmTopic`,
   `CloudSwitchAlarmTopicPolicy`, `CloudSwitchAlarmSubscription`, `CloudSwitchAlarmPermission`,
   `CloudSwitchNoticeTopic`, `CloudSwitchState`, `CloudSwitchFn` with its role and invoke config (Add);
   `MonthlyBudget` (Modify, Replacement
   `True` — expected; only `UserPool`, `ProgressTable` and `SongsTable` must never show `True`). Budgets
   checks it may publish to a subscriber topic when a budget is saved (the console's "Invalid SNS
   topic" error), so a deploy that succeeds should mean the topic policy works. The rehearsal cannot
   test that part: it publishes as you, not as Budgets.
3. An email "AWS Notification - Subscription Confirmation" arrives at `BudgetEmail`: **Confirm
   subscription**. Until you do, the switch works but emails no one.
4. Rehearse: publish to the topic (above). Within a minute, an email "Tune Garden: the cloud is switched
   OFF". **A minute after the trip, status** says `"cloud": "off"`. Open https://tunegarden.game: the game
   plays, Home's panel says the cloud is resting, a cloud song link says the same, and creating an account
   says the garden isn't taking new accounts.
5. Switch back on (above); the email "…switched back ON" arrives, and **a minute later, status** says
   `"cloud": "on"` — if it doesn't, run the switch-on command again.

## The daily sign-up limit

Set in `template.yaml` by TUN-88; the design and the cost arithmetic are in
`reviews/TUN-88-daily-signup-limit.md`. Sign-ups go to Cognito, not through the API, so the throttle
never sees them: this is their limit.

**What it does.** The sign-up trigger (`PreSignUpFn`, `src/presignup-api.mjs`) counts each sign-up
against its **UTC day** — the day it starts in — before confirming the account. Past **100** in a day it
refuses, until 00:00 UTC (18:00 in Chicago, 19:00 in summer). The count is one row a day in the DynamoDB
table `music-garden-signup-count` (`SignUpCountTable`): `day` (`2026-11-15`), `signups`, and `expiresAt`,
from which DynamoDB's time-to-live deletes the row a few days later, free. Each sign-up is one atomic
conditional write, so **at most 100 public sign-ups are counted against each UTC day**, however many
arrive at once; the function may do nothing else with the table (`dynamodb:UpdateItem` on it, no read).
That is a cap on sign-ups let through, not an exact count of accounts made on a calendar date: one begun
at 23:59:59 counts against that day even if Cognito finishes it after midnight, accounts you make
yourself are not counted, and a counted sign-up can still fail to become an account (*What is counted*).

- **What players see.** Past the limit: "🌱 So many new gardeners joined today that the garden is full!
  Keep playing as a guest — your garden is saved on this device — and make your account tomorrow."
  Cognito's own text, which the game does not show, is "PreSignUp failed with error
  daily-signup-limit." Guests play on, and existing players sign in as usual: sign-in never runs this
  trigger.
- **The accepted trade.** A script can use up the day's 100 early and lock real children out of making an
  account until the next UTC day. They keep playing as guests, and their garden stays on their device
  until they can make the account. (Planning accepted this over a CAPTCHA or a paid firewall, 2026-11-13.)
- **If the count cannot be reached** — DynamoDB fails or takes over 2.5 seconds (Cognito gives the
  trigger 5), the table is missing, or the setting is not a whole number — **every sign-up is refused**,
  with TUN-87's "The garden isn't taking new accounts just now" message. On purpose: allowing them would
  let a broken deploy switch the limit off unseen; refusing them costs a child only the account, and
  shows at once. The reason goes to CloudWatch (the function's log group), never to the player.
- **What is counted.** Every sign-up the trigger lets through, even one Cognito then fails (a retry after a
  slow answer, a taken username if Cognito checks it after the trigger): the count can only run high, never
  low. Accounts you create yourself with `aws cognito-idp admin-create-user` are not counted. Any other
  kind of sign-up (a social login, say — none is configured) is refused until the trigger knows it.
- **What it costs.** One write per counted sign-up — about $0.002 a month at 100 a day. A refused sign-up
  costs one short Lambda call and its log lines. A month-long flood of them is a scenario the review
  record prices at about $19–$38 a month (depending on log bytes per call, not yet measured), before log
  storage and cache misses. The [cost switch](#the-cost-switch) stops the trigger altogether, but only
  hours after the month's spend passes $30 (billing data reaches Budgets hours late): a delay, not a
  ceiling.
- **What it cannot bound.** Each day's 100 accounts can each fill TUN-83's per-account allowance (about
  1.7 MB) and, if signed in every month, stay Cognito monthly active users: the review record works out
  both, month by month. The cap makes that grow over months rather than minutes; it does not stop it.

**To change the limit**, edit `DAILY_SIGNUP_LIMIT` on `PreSignUpFn` in `template.yaml`, the approved
value in `tests/backend-template.test.mjs`, this section and the arithmetic in the review record, then
deploy ([Future deploys](#future-deploys)). `0` refuses every sign-up. Changing it keeps the day's count:
raising it lets the difference through today; lowering it takes back no account already made.

**In a hurry** (no deploy): Lambda console → `PreSignUpFn`'s function (named
`music-garden-PreSignUpFn-…`) → Configuration → Environment variables → edit `DAILY_SIGNUP_LIMIT`. Wait
until the function's *Last update status* says **Successful** before trusting it. A console change is
drift: a later deploy may or may not put the template's value back, so **put it back by hand** when you
are done, and check it.

**Don't delete the table or today's row to "reset" the day.** Deleting the table makes every sign-up fail
closed until the table is recreated — and an ordinary `sam deploy` is not sure to do that, because
CloudFormation still believes the table exists (AWS's knowledge-center article "How do I recreate a
resource deleted outside CloudFormation" has the procedure). Deleting today's row loses the day's count, so up to another 100 get
through — yet a warm function that has already seen the day full keeps refusing from memory, without
looking at the table, until the next UTC day. To let more through today, raise the limit instead.

## What an account may hold

Since TUN-93 an account holds **nothing personal** (`DESIGN.md` §11b has the full inventory, written for
a reader checking what the game collects; the design record is `reviews/TUN-93-garden-name-accounts.md`).

- **The username is a generated garden name**, lower case (`brave-otter-42`): an adjective and an animal or
  plant from the game's lists, and a number 10–99 from its list, never one of five banned pairs. The game
  shows it in title case. The sign-up trigger refuses any other username, from the game's sign-up and from
  `AdminCreateUser` alike, with `signup-not-garden-name`. Its copy of the lists, `src/garden-words.mjs`,
  must stay identical to `js/garden-words.js` (`tests/garden-words.test.mjs` fails otherwise); **deploy a
  list change before the client that rolls the new words**, or the new names are refused.
- **No attributes.** A sign-up carrying `email`, `phone_number` or any of Cognito's free-text standard
  attributes (`REFUSED_ATTRIBUTES` in `src/presignup-api.mjs`) is refused with `signup-has-attributes`,
  before the day's counter is touched. Only attribute names are logged. Nothing is auto-verified.
- **The browser client reads and writes one attribute, `updated_at`** (`template.yaml`), which holds no
  text a person typed. Left out, those lists would mean every standard attribute — a signed-in page could
  add an email or a name to its account after sign-up. AWS does not document an empty list as "none".
- **No self-service recovery** (`admin_only`): there is no email or phone to send a reset to. The garden
  card is the recovery; a lost card loses the account.
- **To make an account yourself** (`AdminCreateUser`, the console's *Create user*): a garden name the lists
  allow, lower case, and no email or phone — anything else is refused, as from the game. Give it a
  password of four lower-case words from `PASSPHRASE_WORDS` joined by hyphens, which is what the game's
  sign-in sends for a card, and make it permanent (`aws cognito-idp admin-set-user-password … --permanent`):
  the game cannot answer Cognito's "choose a new password" step.
- **Accounts made before TUN-93** (the owner's few test accounts) keep their free-text usernames and any
  email until TUN-101 removes them. The game's sign-in sends a name that is not shaped like a garden name
  exactly as typed, so they still sign in.

## What the API accepts

Since TUN-83 the server stores only songs and progress the game really writes. `src/validate.mjs` is
the **one place on the server that knows both formats**. `songs-api.mjs` and `progress-api.mjs` call
it on every write. The rules, field by field, are in `validate.mjs` itself and in
`reviews/TUN-83-real-songs-and-progress.md`. In short:

- **Known keys only, closed lists for every string.** A song is a v3 song (`SAVE-SHARE.md` § 3).
  Numbers must be in range: pitch 0–127, column inside `cols`, lane 0–2, tempo 40–180, groove 0–6,
  pickup inside one bar. `cols` may be 16–100,000 and a note's length 1–100,000
  (`SONG_COLS_LIMIT`): a song saved before TUN-84 can be wider than today's 1,920-column Studio, and
  the game clamps it on load. Strings come from closed lists: the
  palette, the voice (today's eight, plus the retired `pluck` and `pad`, which old settings still
  carry), the track kind and the meter. A song may have at most 1,000 notes and 1,000 hits. Progress
  is the shape `commitProgress()` writes. Its package and region names are closed lists too, checked
  as set members, so `"constructor"` is no package. Anything else is refused.
- **No free text but the title.** A song's `meta` (quest ids, `author`, `cloudId`…) is checked for
  known keys and then dropped. The stored `meta` is `{ title, created, updated }`, and `meta.title`
  is always the stored title (`sanitizeTitle`, unchanged). Progress has **no free text at all** since
  TUN-93: a progress record carrying the player's `name` is refused (400 `bad progress`), because the
  name stays on the device, and `GET /progress` leaves out a `name` stored before TUN-93 (in either stored
  shape), returning everything else as it was.
- **Writes are rebuilt.** What is stored is rebuilt from the checked fields, never the request as it
  came. It is stored as JSON text (`payload`, `data`), so the stored size is the size the cap
  measured. Reads are never checked: a row written before TUN-83 loads as it did, and an old map and
  new text both read back the same.
- **Refusals carry fixed messages.** A body that does not parse is `400 bad json`. One that fails a
  check is `400 bad song`, `bad progress` or `bad request`. One over a size cap is `413 too large`,
  checked before parsing. Anything unexpected is `500 server error`. The reason goes to CloudWatch,
  never to the caller.

| Cap | Value | Where |
|---|---|---|
| Stored song (UTF-8) | 16 KB (16,384 bytes) | `MAX_SONG_BYTES`; the owner, 2026-11-14 |
| Song request body | 17 KB | `MAX_SONG_BODY_BYTES` (title and dropped `meta` ride along) |
| Progress (request and stored) | 16 KB | `MAX_PROGRESS_BYTES`; the owner, 2026-11-14 |
| Cloud songs per account | 50, **soft** | `MAX_PER_USER` |

**Per-account ceiling: about 50 × 16 KB = 800 KB of songs** (stored twice: the table and the
ALL-projection `byOwner` index), plus one progress row of at most 16 KB. The song count pages through
the whole index, but it is a soft cap. Two shares at the same moment can both see 49, and the index
lags writes slightly, so an account can pass 50 by one or two. Accounts already over a cap keep what
they have.

**What the caps cost.** With these caps, every route used flat out for a month costs about
**$155** at the nominal throttle. TUN-82's corrected figure was $119.62. The difference is the 16 KB
progress cap instead of 8 KB, and each full item's keys and other attributes, which take it to 17
write units, not 16. The route table is in `reviews/TUN-83-real-songs-and-progress.md` § The
arithmetic. It is a scenario, not a bound: the throttle measured about 5× looser than configured.
The budget email and the [cost switch](#the-cost-switch) bound the month. Replacing an old row bigger than the cap is
billed at the old size, once.

**When the game grows, check the caps.** The largest progress the game can write is every package
completed, with every distinct tool crafted in each package that has Fuse. Today that is 13,310
bytes. A new Fuse package, a wider palette or a new progress field makes it bigger.
`tests/backend-validate.test.mjs` builds that progress through the real game and **fails once it no
longer fits under `MAX_PROGRESS_BYTES` with 10% to spare**. When it does, raise the cap and redo the
cost line above. Do the same for the song cap if the Studio's field or a song's fields grow
(`MAX_COLS`, multi-voice, velocity).

**Changing a format, or adding a package, region, voice, companion or meter:** change
`validate.mjs` in the same PR. The drift tests in `tests/backend-validate.test.mjs` fail until you
do. **Deploy the backend before the client merges.** An older client never sends the new value, but
a newer client against the old backend is refused. A refused progress save is worse than a failed
one: sign-in replaces local progress with the cloud copy, so the stale copy comes back over newer
play.

**Rolling back past TUN-83** would bring back unchecked storage and 400 KB writes. It would also
break every song shared after the deploy, because older code returns the stored JSON text as a
string, which the game cannot open. Fix forward instead.

## Notes
- **What's secret vs not:** your AWS sign-in (the `aws sso login` token in `~/.aws/sso/cache`, which expires on its own) is secret. An access key never belongs in the repository, and the root user never has one ([One-time setup](#one-time-setup-windows--powershell)). `UserPoolId` / `UserPoolClientId` / `ApiUrl` are **not** secret.
- **CORS** is scoped to `https://tunegarden.game` and `https://www.tunegarden.game` in `template.yaml` — nothing else: Cloudflare's previews (`*.music-garden.pages.dev`) and the retired `music-garden.netlify.app` cannot call the API (TUN-76). Adding an origin is the owner's decision; `tests/backend-template.test.mjs` holds the list, so change both. To see what the live API allows, send it a preflight; an allowed origin comes back in an `access-control-allow-origin` line, any other gets none:
  ```powershell
  curl.exe -s -i -X OPTIONS https://xush1pnxc7.execute-api.us-east-1.amazonaws.com/songs/x -H "Origin: https://tunegarden.game" -H "Access-Control-Request-Method: GET"
  ```
- **Recovery:** none by the player: accounts hold no email or phone (TUN-93, [What an account may hold](#what-an-account-may-hold)). The printed or saved garden card is the recovery.
- **Cost:** Cognito has a large free tier; DynamoDB on-demand + Lambda + HTTP API are pay-per-request and negligible at hobby scale. The throttle, the reserved concurrency and the $30 budget alert are in [Limits and budget](#limits-and-budget).
