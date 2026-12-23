# Windows PowerShell 5.1. No switch = inspect and validate only.
[CmdletBinding(DefaultParameterSetName='Inspect')]
param(
    [Parameter(ParameterSetName='Maps')][switch]$ApplyMaps,
    [Parameter(ParameterSetName='Dns')][switch]$PublishDns,
    [Parameter(ParameterSetName='Dns',Mandatory=$true)][ValidatePattern('^[0-9a-f]{40}$')][string]$ExpectedSha,
    [Parameter(ParameterSetName='Dns',Mandatory=$true)][ValidatePattern('^[0-9a-f]{40}$')][string]$PreviousSha,
    [Parameter(ParameterSetName='Test')][switch]$SelfTest
)
$ErrorActionPreference = 'Stop'
$apps = 'office','ledger','house','sawti','farm'
$ip = '35.227.222.78'
$compute = 'https://compute.googleapis.com/compute/v1/projects/halavhrb/global'
$backend = 'https://www.googleapis.com/compute/v1/projects/halavhrb/global/backendServices'
$zone = 'https://dns.googleapis.com/dns/v1/projects/halavhrb/managedZones/hrb-it-com'
$manager = 'https://certificatemanager.googleapis.com/v1/projects/halavhrb/locations/global'
$maps = 'hrb-https-map','hrb-http-redirect'

function Invoke-HrbApi($url, $method = 'GET', $data = $null) {
    $options = @{Uri=$url; Method=$method; Headers=$auth; TimeoutSec=45; MaximumRedirection=0; UseBasicParsing=$true}
    if ($null -ne $data) {
        $options.ContentType = 'application/json'
        $options.Body = ConvertTo-Json -InputObject $data -Depth 20 -Compress
    }
    Invoke-RestMethod @options
}

function Test-HrbRedirect($redirect, $target) {
    return ($redirect.httpsRedirect -eq $true -and !$redirect.stripQuery -and
        $redirect.redirectResponseCode -eq 'MOVED_PERMANENTLY_DEFAULT' -and
        [string]$redirect.hostRedirect -eq $target -and !$redirect.pathRedirect -and !$redirect.prefixRedirect)
}

function Get-HrbPlan($name, $old) {
    $secure = $name -ceq 'hrb-https-map'
    if ($old.name -cne $name -or !$old.fingerprint -or $old.defaultRouteAction -or $old.headerAction) {
        throw "Unexpected map: $name"
    }
    $resource = @{name=$name; hostRules=@(); pathMatchers=@()}
    if ($secure) {
        if ($old.defaultService -cne "$backend/hrb-engine-backend" -or $old.defaultUrlRedirect) { throw 'HTTPS fallback drift' }
        $resource.defaultService = $old.defaultService
    } else {
        if ($old.defaultService -or !(Test-HrbRedirect $old.defaultUrlRedirect 'hrb.it.com')) { throw 'HTTP fallback drift' }
        $resource.defaultUrlRedirect = $old.defaultUrlRedirect
    }
    $active = ($old.hostRules.Count -gt 0 -or $old.pathMatchers.Count -gt 0)
    $complete = $active -and $old.hostRules.Count -eq 5
    if ($active -and ($old.hostRules.Count -notin 4,5 -or $old.pathMatchers.Count -ne $old.hostRules.Count)) { throw "Foreign routes: $name" }
    foreach ($app in $apps) {
        $fqdn = "$app.hrb.it.com"
        $key = "hrb-$app"
        $resource.hostRules += @{hosts=@($fqdn); pathMatcher=$key}
        $matcher = @{name=$key}
        if ($secure) {
            $target = if ($app -eq 'house') { 'hrb-smart-house' } else { $key }
            $matcher.defaultService = "$backend/$target-backend"
        }
        else { $matcher.defaultUrlRedirect = @{httpsRedirect=$true; stripQuery=$false; redirectResponseCode='MOVED_PERMANENTLY_DEFAULT'} }
        $resource.pathMatchers += $matcher
        if (!$active -or ($app -eq "farm" -and $old.hostRules.Count -eq 4)) { continue }
        $rules = @($old.hostRules | Where-Object { $_.pathMatcher -ceq $key -and $_.hosts.Count -eq 1 -and $_.hosts[0] -ceq $fqdn })
        $paths = @($old.pathMatchers | Where-Object { $_.name -ceq $key })
        $path = $paths[0]
        if ($rules.Count -ne 1 -or $paths.Count -ne 1 -or $path.pathRules -or $path.routeRules -or $path.defaultRouteAction -or $path.headerAction) { throw "Route drift: $fqdn" }
        if ($secure -and $app -eq 'house' -and !$path.defaultUrlRedirect -and $path.defaultService -ceq "$backend/hrb-house-backend") {
            $complete = $false
            continue
        }
        if ($secure -and ($path.defaultService -cne $matcher.defaultService -or $path.defaultUrlRedirect)) { throw "Backend drift: $fqdn" }
        if (!$secure -and ($path.defaultService -or !(Test-HrbRedirect $path.defaultUrlRedirect ''))) { throw "Redirect drift: $fqdn" }
    }
    return @{name=$name; active=$complete; resource=$resource; fingerprint=$old.fingerprint}
}

function Get-HrbAdditions($records) {
    foreach ($app in $apps) {
        $fqdn = "$app.hrb.it.com."
        $found = @($records | Where-Object { $_.name -eq $fqdn -and $_.type -in 'A','AAAA','CNAME','NS' })
        if (!$found.Count) { @{name=$fqdn; type='A'; ttl=300; rrdatas=@($ip)} }
        elseif ($found.Count -ne 1 -or $found[0].type -ne 'A' -or $found[0].ttl -ne 300 -or
                $found[0].rrdatas.Count -ne 1 -or $found[0].rrdatas[0] -ne $ip) { throw "DNS drift: $fqdn" }
    }
}

if ($SelfTest) {
    foreach ($name in $maps) {
        $mock = @{name=$name; fingerprint='unit'}
        if ($name -eq $maps[0]) { $mock.defaultService = "$backend/hrb-engine-backend" }
        else { $mock.defaultUrlRedirect = @{hostRedirect='hrb.it.com'; httpsRedirect=$true; stripQuery=$false; redirectResponseCode='MOVED_PERMANENTLY_DEFAULT'} }
        $plan = Get-HrbPlan $name $mock
        $mock.hostRules = $plan.resource.hostRules
        $mock.pathMatchers = $plan.resource.pathMatchers
        if ($plan.active -or !(Get-HrbPlan $name $mock).active) { throw 'Idempotence check failed' }
        $mock.hostRules = @($mock.hostRules[0..3])
        $mock.pathMatchers = @($mock.pathMatchers[0..3])
        if ($name -eq $maps[0]) { $mock.pathMatchers[2].defaultService = "$backend/hrb-house-backend" }
        $upgrade = Get-HrbPlan $name $mock
        if ($upgrade.active -or $upgrade.resource.hostRules.Count -ne 5) { throw 'Four-host upgrade failed' }
        if ($name -eq $maps[0] -and $upgrade.resource.pathMatchers[2].defaultService -ne "$backend/hrb-smart-house-backend") { throw 'House upgrade failed' }
        $mock.hostRules[0].hosts = @('*')
        $blocked = $false
        try { $null = Get-HrbPlan $name $mock } catch { $blocked = $true }
        if (!$blocked) { throw 'Wildcard accepted' }
    }
    $records = @(Get-HrbAdditions @())
    if ($records.Count -ne 5 -or @(Get-HrbAdditions $records).Count -ne 0) { throw 'DNS check failed' }
    $records[0].type = 'CNAME'
    $blocked = $false
    try { $null = Get-HrbAdditions $records } catch { $blocked = $true }
    if (!$blocked) { throw 'DNS conflict accepted' }
    'PASS: offline maps, DNS, conflict rejection'
    return
}

$auth = @{}
try {
    $credential = & gcloud.cmd auth print-access-token --project=halavhrb --quiet
    if ($LASTEXITCODE -ne 0 -or !$credential) { throw 'gcloud authentication unavailable' }
    $auth.Authorization = "Bearer $credential"
    $credential = $null
    $plans = foreach ($name in $maps) {
        $url = "$compute/urlMaps/$name"
        $plan = Get-HrbPlan $name (Invoke-HrbApi $url)
        if (!$plan.active) {
            if ($PublishDns) { throw "Map not installed: $name" }
            $result = (Invoke-HrbApi "$url/validate" POST @{resource=$plan.resource}).result
            if (!$result.loadSucceeded -or $result.loadErrors -or $result.testFailures) { throw "Validation failed: $name $($result.loadErrors)" }
        }
        Write-Host "$name active=$($plan.active) validated"
        $plan
    }
    if ($ApplyMaps) {
        foreach ($plan in $plans) {
            if ($plan.active) { continue }
            $url = "$compute/urlMaps/$($plan.name)"
            # Atomic optimistic lock. The fallback and all unrelated fields are left untouched.
            $patch = @{fingerprint=$plan.fingerprint; hostRules=$plan.resource.hostRules; pathMatchers=$plan.resource.pathMatchers}
            $op = Invoke-HrbApi $url PATCH $patch
            for ($n=0; $n -lt 45 -and $op.status -ne 'DONE'; $n++) {
                Start-Sleep -Seconds 2
                $op = Invoke-HrbApi "$compute/operations/$($op.name)"
            }
            if ($op.status -ne 'DONE' -or $op.error) { throw "Check operation $($op.name): $($op.error.errors.message)" }
            if (!(Get-HrbPlan $plan.name (Invoke-HrbApi $url)).active) { throw 'Map readback failed' }
            Write-Host "$($plan.name) verified"
        }
    }
    if (!$PublishDns) { return }

    $entries = (Invoke-HrbApi "$manager/certificateMaps/hrb-web-map/certificateMapEntries?pageSize=1000").certificateMapEntries
    foreach ($app in $apps) {
        $fqdn = "$app.hrb.it.com"
        $certId = if ($app -eq 'farm') { 'hrb-farm-cert' } else { 'hrb-platforms-dns' }
        $cert = Invoke-HrbApi "$manager/certificates/$certId"
        $certNames = @("projects/halavhrb/locations/global/certificates/$certId",
                       "projects/933480943206/locations/global/certificates/$certId")
        if ($certNames -cnotcontains $cert.name -or $cert.managed.state -ne 'ACTIVE') { throw "TLS certificate not active: $fqdn" }
        $release = if ($app -in 'farm','house') { $ExpectedSha } else { $PreviousSha }
        $entry = @($entries | Where-Object { $_.hostname -eq $fqdn -and $_.state -eq 'ACTIVE' -and $_.certificates.Count -eq 1 -and $certNames -ccontains $_.certificates[0] })
        if ($entry.Count -ne 1 -or $cert.managed.domains -notcontains $fqdn) { throw "TLS mapping incomplete: $fqdn" }
        $probe = & curl.exe -q -fsS --noproxy '*' --max-time 15 --resolve "${fqdn}:443:$ip" "https://$fqdn/healthz"
        if ($LASTEXITCODE -ne 0) { throw "TLS probe failed: $fqdn" }
        $health = $probe | ConvertFrom-Json
        if ($health.platform -cne $app -or $health.ok -ne $true -or $health.sha -cne $release) { throw "Wrong application or source: $fqdn" }
        $redirect = & curl.exe -q -sS --noproxy '*' --max-time 15 --resolve "${fqdn}:80:$ip" -o NUL -w '%{http_code} %{redirect_url}' "http://$fqdn/healthz?check=1"
        if ($LASTEXITCODE -ne 0 -or $redirect -cnotin @("301 https://$fqdn/healthz?check=1", "301 https://${fqdn}:443/healthz?check=1")) { throw "Redirect not propagated: $fqdn" }
        Write-Host "$fqdn TLS and redirect verified, source $($health.sha)"
    }
    $rr = Invoke-HrbApi "$zone/rrsets?maxResults=1000"
    if ($rr.nextPageToken -or !$rr.rrsets) { throw 'Incomplete zone response' }
    $additions = @(Get-HrbAdditions $rr.rrsets)
    if ($additions.Count) {
        $change = Invoke-HrbApi "$zone/changes" POST @{additions=$additions}
        Write-Host "Cloud DNS change $($change.id) submitted"
    }
    $after = Invoke-HrbApi "$zone/rrsets?maxResults=1000"
    if (@(Get-HrbAdditions $after.rrsets).Count) { throw 'DNS readback pending' }
    Write-Host 'All five A records verified in Cloud DNS'
} finally {
    $credential = $null
    $auth.Clear()
}
