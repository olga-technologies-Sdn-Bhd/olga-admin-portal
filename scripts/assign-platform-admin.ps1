# Run as an Entra operator authorized to assign roles on the OLGA admin API apps.
[CmdletBinding(SupportsShouldProcess)]
param([ValidateSet('dev', 'prd', 'both')][string]$Environment = 'both')

$ErrorActionPreference = 'Stop'
$tenantId = '9972baa6-9591-43d7-8b13-59da8e6f1a72'
$userId = '12cb9c4b-2756-4084-9298-0ad4ebb0a06a'
$expectedEmail = 'sreedharan@ol-ga.com'
$roleValue = 'Olga.PlatformAdmin'
$targets = @{
    dev = @{
        AppId = '1aec067a-35c8-4d00-91e9-2a2d6aa81661'
        ServicePrincipalId = '1d1a94ae-89d5-4699-b204-560b69275bca'
        RoleId = '5f841bd8-d1ea-648c-a619-54c0c4b53464'
    }
    prd = @{
        AppId = '645efce6-41dc-4b12-82f0-2288ac5a6a44'
        ServicePrincipalId = '7c997552-4339-42ee-a86f-9168a45ae356'
        RoleId = 'db7e578a-d121-95fc-b3e5-a26fb4b70777'
    }
}
$environments = if ($Environment -eq 'both') { @('dev', 'prd') } else { @($Environment) }

$accessToken = az account get-access-token --tenant $tenantId --resource-type ms-graph --query accessToken -o tsv --only-show-errors
if ($LASTEXITCODE -ne 0 -or -not $accessToken) {
    throw 'Unable to obtain a Microsoft Graph token. Sign in to Azure CLI with an authorized account in the OLGA tenant.'
}
$headers = @{ Authorization = "Bearer $accessToken" }
$graph = 'https://graph.microsoft.com/v1.0'
$user = Invoke-RestMethod -Uri "$graph/users/$($userId)?`$select=id,userPrincipalName,mail,otherMails" -Headers $headers
$addresses = @($user.userPrincipalName, $user.mail) + @($user.otherMails)
if ($user.id -ne $userId -or $expectedEmail -notin $addresses) {
    throw 'The Entra object ID or expected work email did not match.'
}

# Verify every selected app and role before changing either environment.
foreach ($environmentName in $environments) {
    $target = $targets[$environmentName]
    $app = Invoke-RestMethod -Uri "$graph/servicePrincipals/$($target.ServicePrincipalId)?`$select=id,appId,displayName,appRoles" -Headers $headers
    $role = @($app.appRoles | Where-Object { $_.id -eq $target.RoleId -and $_.value -eq $roleValue })
    if ($app.id -ne $target.ServicePrincipalId -or $app.appId -ne $target.AppId -or $app.displayName -ne "olga_admin_api_$environmentName" -or
        $role.Count -ne 1 -or -not $role[0].isEnabled -or 'User' -notin $role[0].allowedMemberTypes) {
        throw "The expected enabled $roleValue role was not found on olga_admin_api_$environmentName."
    }
}

foreach ($environmentName in $environments) {
    $target = $targets[$environmentName]
    $assignmentUrl = "$graph/servicePrincipals/$($target.ServicePrincipalId)/appRoleAssignedTo"
    $next = $assignmentUrl
    $alreadyAssigned = $false
    while ($next) {
        $page = Invoke-RestMethod -Uri $next -Headers $headers
        if ($page.value | Where-Object { $_.principalId -eq $userId -and $_.appRoleId -eq $target.RoleId }) {
            $alreadyAssigned = $true
            break
        }
        $next = $page.'@odata.nextLink'
    }
    if ($alreadyAssigned) {
        Write-Output "$expectedEmail already has $roleValue in $environmentName."
        continue
    }

    if ($PSCmdlet.ShouldProcess("$expectedEmail ($environmentName)", "Assign $roleValue")) {
        $body = @{ principalId = $userId; resourceId = $target.ServicePrincipalId; appRoleId = $target.RoleId } | ConvertTo-Json
        Invoke-RestMethod -Method Post -Uri $assignmentUrl -Headers $headers -ContentType 'application/json' -Body $body | Out-Null
        Write-Output "Assigned $roleValue to $expectedEmail in $environmentName."
    }
}
