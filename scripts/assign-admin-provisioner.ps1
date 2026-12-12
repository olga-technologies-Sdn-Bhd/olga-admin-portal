# Run this .ps1 file with an Entra identity authorized to manage the app and its role assignments.
[CmdletBinding(SupportsShouldProcess)]
param([Parameter(Mandatory)][ValidateSet('dev', 'prd')][string]$Environment)

$ErrorActionPreference = 'Stop'
$tenant = '9972baa6-9591-43d7-8b13-59da8e6f1a72'
$userId = '12cb9c4b-2756-4084-9298-0ad4ebb0a06a'
$expectedEmail = 'sreedharan@ol-ga.com'
$appId = @{
    dev = '1aec067a-35c8-4d00-91e9-2a2d6aa81661'
    prd = '645efce6-41dc-4b12-82f0-2288ac5a6a44'
}[$Environment]
$servicePrincipalId = @{
    dev = '1d1a94ae-89d5-4699-b204-560b69275bca'
    prd = '7c997552-4339-42ee-a86f-9168a45ae356'
}[$Environment]

$accessToken = az account get-access-token --tenant $tenant --resource-type ms-graph --query accessToken -o tsv --only-show-errors
if ($LASTEXITCODE -ne 0 -or -not $accessToken) { throw 'Unable to obtain a Microsoft Graph token from Azure CLI.' }
$graphHeaders = @{ Authorization = "Bearer $accessToken" }
$graph = 'https://graph.microsoft.com/v1.0'
$appUrl = "$graph/applications(appId='$appId')"
$roleValue = 'Olga.AdminProvisioner'
$application = Invoke-RestMethod -Uri $appUrl -Headers $graphHeaders
if ($application.displayName -ne "olga_admin_api_$Environment") { throw 'The Entra app name does not match the selected environment.' }
$user = Invoke-RestMethod -Uri "$graph/users/$($userId)?`$select=id,userPrincipalName,mail,otherMails" -Headers $graphHeaders
# Guest accounts can store their work email in otherMails instead of mail or UPN.
$verifiedAddresses = @($user.userPrincipalName, $user.mail) + @($user.otherMails)
if ($user.id -ne $userId -or $expectedEmail -notin $verifiedAddresses) {
    throw 'The Entra object ID or expected work email did not match.'
}
$role = $application.appRoles | Where-Object value -EQ $roleValue

if (-not $role) {
    if (-not $PSCmdlet.ShouldProcess($application.displayName, "Define $roleValue")) { return }
    $role = @{
        id = [guid]::NewGuid().ToString()
        value = $roleValue
        displayName = 'OLGA Admin Provisioner'
        description = 'Grant community administrator access through the OLGA Admin Portal.'
        allowedMemberTypes = @('User')
        isEnabled = $true
    }
    $existingRoles = @($application.appRoles | Select-Object id, value, displayName, description, allowedMemberTypes, isEnabled)
    $body = @{ appRoles = $existingRoles + @($role) } | ConvertTo-Json -Depth 6
    Invoke-RestMethod -Method Patch -Uri $appUrl -Headers $graphHeaders -ContentType 'application/json' -Body $body | Out-Null
}

if (-not $role.isEnabled -or @($role.allowedMemberTypes).Count -ne 1 -or 'User' -notin $role.allowedMemberTypes) {
    throw "$roleValue must be enabled and assignable only to users or groups."
}

$assignmentUrl = "$graph/servicePrincipals/$servicePrincipalId/appRoleAssignedTo"
$pageUrl = $assignmentUrl
while ($pageUrl) {
    $page = Invoke-RestMethod -Uri $pageUrl -Headers $graphHeaders
    if ($page.value | Where-Object { $_.principalId -eq $userId -and $_.appRoleId -eq $role.id }) {
        Write-Output "$roleValue is already assigned in $Environment."
        return
    }
    $pageUrl = $page.'@odata.nextLink'
}

if ($PSCmdlet.ShouldProcess("$expectedEmail ($Environment)", "Assign $roleValue")) {
    $body = @{ principalId = $userId; resourceId = $servicePrincipalId; appRoleId = $role.id } | ConvertTo-Json
    Invoke-RestMethod -Method Post -Uri $assignmentUrl -Headers $graphHeaders -ContentType 'application/json' -Body $body | Out-Null
    Write-Output "Assigned $roleValue in $Environment."
}
