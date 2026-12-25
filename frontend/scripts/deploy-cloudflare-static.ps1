# Grid Pulse — Local Cloudflare Workers Static-First Deployment Script
# Preserves gitignored `frontend/public/static-api/` (544 gzip replays + 51 API JSONs).
#
# IMPORTANT:
# Disable GitHub automatic deployments in the Cloudflare Workers dashboard before
# using this workflow, otherwise a Git push will redeploy without `static-api/`.

$ErrorActionPreference = "Stop"

$FrontendDir = Split-Path -Parent $PSScriptRoot
$StaticApiSrc = Join-Path $FrontendDir "public\static-api"
$OutputPublic = Join-Path $FrontendDir ".output\public"
$WranglerCfg = Join-Path $FrontendDir ".output\server\wrangler.json"

if (-not (Test-Path (Join-Path $StaticApiSrc "replay"))) {
    throw "Missing $StaticApiSrc\replay. Run backend/scripts/generate_static_deploy_data.py first."
}

$ReplayCount = (Get-ChildItem -Path (Join-Path $StaticApiSrc "replay") -Recurse -Filter "*.json.gz").Count
if ($ReplayCount -lt 544) {
    throw "Expected 544 replay .json.gz files, found $ReplayCount."
}

Write-Host "Verified $ReplayCount replay files in $StaticApiSrc." -ForegroundColor Green

Push-Location $FrontendDir
try {
    Remove-Item Env:VITE_ANALYTICS_API_URL -ErrorAction SilentlyContinue
    npm run build
    Copy-Item -Force (Join-Path $FrontendDir "public\_headers") (Join-Path $OutputPublic "_headers")
    $OutputStaticApi = Join-Path $OutputPublic "static-api"
    if (Test-Path $OutputStaticApi) {
        Remove-Item -Recurse -Force $OutputStaticApi
    }
    Copy-Item -Recurse -Force $StaticApiSrc $OutputStaticApi
    $StagedReplays = (Get-ChildItem -Path (Join-Path $OutputStaticApi "replay") -Recurse -Filter "*.json.gz").Count
    if ($StagedReplays -ne 544) {
        throw "Expected 544 staged replay files in $OutputStaticApi\replay, found $StagedReplays."
    }
    Write-Host "Staged exactly $StagedReplays replay files (no duplicates)." -ForegroundColor Green
    npx wrangler deploy --config $WranglerCfg --name grid-pulse
} finally {
    Pop-Location
}
