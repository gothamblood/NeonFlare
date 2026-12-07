const toolsTerraformConfig = {
  "background": "../assets/images/atlantis.png",
  "tools":
  [
    {
      "id": "core",
      "name": "Core workflow",
      "desc": "init, plan, apply, destroy",
      "lines": [
        {
          "c": "---- Common -----"
        },
        "[Init] — terraform init",
        "[Format] — terraform fmt -recursive",
        "[Validate] — terraform validate",
        "[Plan] — terraform plan -out=tfplan",
        "[Apply plan] — terraform apply tfplan",
        "[Apply directly] — terraform apply",
        "[Destroy] — terraform destroy",
        "[Target a resource] — terraform plan -target=<resource.address>"
      ]
    },
    {
      "id": "state",
      "name": "State",
      "desc": "Inspect, move, import, unlock",
      "lines": [
        {
          "c": "---- Common -----"
        },
        "[List resources] — terraform state list",
        "[Show resource] — terraform state show <resource.address>",
        "[Move (rename)] — terraform state mv <old.address> <new.address>",
        "[Remove from state] — terraform state rm <resource.address>",
        "[Import existing] — terraform import <resource.address> <id>",
        "[Force-unlock] — terraform force-unlock <lock-id>",
        "[Refresh] — terraform apply -refresh-only",
        {
          "c": "---- Secrets in state -----"
        },
        "[Grep state for secrets] — terraform show -json | jq '..|.values?.password? // empty'"
      ]
    },
    {
      "id": "security",
      "name": "Security scanning",
      "desc": "Misconfig, policy, drift",
      "danger": true,
      "lines": [
        {
          "c": "---- tfsec / Trivy -----"
        },
        "[Scan directory] — tfsec .",
        "[Scan (Trivy alias)] — trivy config .",
        "[Fail CI on high] — tfsec . --minimum-severity HIGH",
        {
          "c": "---- Checkov -----"
        },
        "[Scan directory] — checkov -d .",
        "[Specific framework] — checkov -d . --framework terraform",
        "[Skip a check] — checkov -d . --skip-check <CKV_ID>",
        {
          "c": "---- Drift detection -----"
        },
        "[Plan (detects drift)] — terraform plan -detailed-exitcode",
        "[driftctl] — driftctl scan"
      ]
    },
    {
      "id": "workspaces",
      "name": "Workspaces & modules",
      "desc": "Environments, remote modules",
      "lines": [
        {
          "c": "---- Common -----"
        },
        "[List workspaces] — terraform workspace list",
        "[New workspace] — terraform workspace new <env>",
        "[Switch workspace] — terraform workspace select <env>",
        "[Show outputs] — terraform output",
        "[Show output (raw)] — terraform output -raw <name>",
        "[Get modules] — terraform get -update",
        "[Graph dependencies] — terraform graph | dot -Tpng > graph.png"
      ]
    }
  ]
};
