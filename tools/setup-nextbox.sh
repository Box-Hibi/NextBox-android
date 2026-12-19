#!/usr/bin/env bash
# Run in the owner's Google Cloud Shell, never in Actions or a public terminal.
set -euo pipefail
set +x
umask 077
repo=Box-Hibi/NyxBox
pkg=io.github.boxhibi.nyxbox
home="$HOME/.nextbox-release"
mkdir -p "$home"
chmod 700 "$home"
temp=$(mktemp -d)
trap 'rm -rf -- "$temp"' EXIT
cd "$temp"
export GH_CONFIG_DIR="$temp/gh"
if ! command -v gh >/dev/null || ! gh variable set --help >/dev/null 2>&1; then
    sudo apt-get update -qq
    sudo apt-get install -y gh
fi
if ! command -v keytool >/dev/null; then sudo apt-get install -y openjdk-17-jdk-headless; fi
for program in openssl keytool jq gh; do command -v "$program" >/dev/null; done
if ! gh auth status --hostname github.com >/dev/null 2>&1; then
    gh auth login --hostname github.com --git-protocol https --web
fi
owner=$(gh api user --jq .login)
[[ "$owner" == Box-Hibi ]] || { echo 'Usa la cuenta propietaria Box-Hibi.' >&2; exit 1; }
gh api "repos/$repo" > repo.json
jq -e '.permissions.admin == true and .default_branch == "main"' repo.json >/dev/null
repo_id=$(jq -r .id repo.json)
user_id=$(jq -r .owner.id repo.json)
gh api "repos/$repo/actions/secrets" --paginate --jq '.secrets[].name' > names
gh api "repos/$repo/actions/variables" --paginate --jq '.variables[]|select(.name=="NEXTBOX_CERT")|.value' > existing
key="$home/nextbox.p12"
pass="$home/nextbox.password"
if [[ ! -f "$key" ]]; then
    if [[ -s existing ]] || grep -Eq '^NEXTBOX_(P12|PASSWORD)$' names; then
        echo 'Ya hay una firma en GitHub. Se detuvo el proceso para protegerla. Recupera tu respaldo privado.'
        exit 1
    fi
    if [[ ! -s "$pass" ]]; then openssl rand -hex 32 > "$pass"; fi
    keytool -genkeypair -keystore "$key" -storetype PKCS12 -alias nextbox \
      -keyalg RSA -keysize 4096 -validity 11000 -storepass:file "$pass" -dname "CN=Nextbox, O=Box-Hibi"
fi
chmod 600 "$key" "$pass"
fingerprint=$(keytool -exportcert -alias nextbox -keystore "$key" -storepass:file "$pass" | sha256sum | cut -d' ' -f1)
if [[ -s existing && "$(cat existing)" != "$fingerprint" ]]; then echo 'La firma existente es diferente. Se detuvo la publicación.'; exit 1; fi
if [[ ! -s existing ]] && grep -Eq '^NEXTBOX_(P12|PASSWORD)$' names; then echo 'Ya hay secretos sin huella registrada. Verifica el respaldo antes de continuar.'; exit 1; fi
gh variable set NEXTBOX_CERT -R "$repo" --body "$fingerprint"
base64 -w0 "$key" | gh secret set NEXTBOX_P12 -R "$repo"
tr -d '\n' < "$pass" | gh secret set NEXTBOX_PASSWORD -R "$repo"
echo "Firma registrada. Guarda de forma privada $key y $pass en lugares seguros separados. Nunca los subas al repositorio."
if [[ "${1:-}" != --solo-firma ]]; then
    fb(){ npx -y firebase-tools@latest "$@"; }
    fb --version
    fb login:list
    if ! fb login:list --json | jq -e '.result | length > 0' >/dev/null; then fb login --no-localhost; fi
    if [[ ! -s "$home/project" ]]; then echo "nextbox-$(openssl rand -hex 6)" > "$home/project"; fi
    project=$(cat "$home/project")
    [[ "$project" =~ ^nextbox-[a-f0-9]{12}$ ]]
    fb projects:list --json > projects.json
    if ! jq -e --arg id "$project" '.result[]|select(.projectId==$id)' projects.json >/dev/null; then
        echo "Proyecto de Nextbox: $project"
        if gcloud projects describe "$project" --format='value(projectId)' > cloud-id 2>/dev/null && grep -Fxq "$project" cloud-id; then
            operation=projects:addfirebase
            args=()
        else
            operation=projects:create
            args=(--display-name Nextbox)
        fi
        if ! fb "$operation" "$project" "${args[@]}" --non-interactive; then
            echo 'No se pudo activar Firebase. Revisa las condiciones con tu cuenta en https://console.firebase.google.com/'
            echo 'Diagnóstico sin credenciales:'
            if [[ -f firebase-debug.log ]]; then
                grep -Eo 'PERMISSION_DENIED|FAILED_PRECONDITION|RESOURCE_EXHAUSTED|ALREADY_EXISTS|UNAUTHENTICATED|NOT_FOUND|SERVICE_DISABLED|TERMS_OF_SERVICE|[Tt]erms of [Ss]ervice|HTTP Error: [0-9]{3}' firebase-debug.log | sort -u || true
            fi
            exit 1
        fi
    fi
    fb apps:list ANDROID --project "$project" --json > apps.json
    app=$(jq -r --arg pkg "$pkg" '[.result[]|select(.packageName==$pkg or .displayName=="Nextbox")][0].appId // empty' apps.json)
    if [[ -z "$app" ]]; then
        fb apps:create ANDROID Nextbox --package-name "$pkg" --project "$project" --json > app.json
        app=$(jq -er .result.appId app.json)
    fi
    fb apps:sdkconfig ANDROID "$app" --project "$project" --out google-services.json --non-interactive
    jq -e --arg pkg "$pkg" --arg project "$project" '.project_info.project_id==$project and any(.client[]; .client_info.android_client_info.package_name==$pkg)' google-services.json >/dev/null
    gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com fcm.googleapis.com --project "$project"
    number=$(gcloud projects describe "$project" --format='value(projectNumber)')
    account="nextbox-notices@$project.iam.gserviceaccount.com"
    if ! gcloud iam service-accounts describe "$account" --project "$project" >/dev/null 2>&1; then
        gcloud iam service-accounts create nextbox-notices --display-name="Nextbox FCM" --project "$project"
    fi
    wait_for_iam(){
        local delay
        for delay in 2 4 8 16 32 45; do
            if "$@" 2>"$temp/iam.err"; then return 0; fi
            if ! grep -Eqi 'does not exist|not found|NOT_FOUND|please retry|ABORTED|temporarily unavailable' "$temp/iam.err"; then
                cat "$temp/iam.err" >&2
                return 1
            fi
            echo "Google aún está registrando los permisos. Nuevo intento en $delay segundos…" >&2
            sleep "$delay"
        done
        "$@"
    }
    wait_for_iam gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$account" --role=roles/firebasecloudmessaging.admin --condition=None --quiet >/dev/null
    pool=nextbox-github
    scope=(--location=global --project="$project")
    if ! gcloud iam workload-identity-pools describe "$pool" "${scope[@]}" >/dev/null 2>&1; then
        gcloud iam workload-identity-pools create "$pool" "${scope[@]}"
    fi
    flags=(--workload-identity-pool="$pool" "${scope[@]}")
    conditions="assertion.repository_id=='$repo_id' && assertion.actor_id=='$user_id' && assertion.ref=='refs/heads/main' && assertion.workflow_ref=='$repo/.github/workflows/avisos.yml@refs/heads/main' && assertion.event_name=='workflow_dispatch'"
    cmd=create-oidc
    if gcloud iam workload-identity-pools providers describe github "${flags[@]}" >/dev/null 2>&1; then cmd=update-oidc; fi
    wait_for_iam gcloud iam workload-identity-pools providers "$cmd" github "${flags[@]}" \
      --issuer-uri=https://token.actions.githubusercontent.com \
      --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id" \
      --attribute-condition="$conditions"
    path="projects/$number/locations/global/workloadIdentityPools/$pool"
    gh secret set NEXTBOX_GOOGLE_SERVICES -R "$repo" < google-services.json
    gh variable set FIREBASE_PROJECT -R "$repo" --body "$project"
    if wait_for_iam gcloud iam service-accounts add-iam-policy-binding "$account" --project "$project" \
      --role=roles/iam.workloadIdentityUser --member="principalSet://iam.googleapis.com/$path/attribute.repository_id/$repo_id" >/dev/null; then
        gh variable set FCM_ACCOUNT -R "$repo" --body "$account"
        gh variable set WIF_PROVIDER -R "$repo" --body "$path/providers/github"
        echo 'Permiso para enviar avisos concedido.'
    else
        echo 'Envío inmediato desde GitHub pendiente de autorización IAM. La bandeja periódica sigue disponible.' >&2
        if [[ "${1:-}" != --publicar ]]; then exit 1; fi
    fi
    echo "Firebase configurado en https://console.firebase.google.com/project/$project/overview"
fi
if [[ "${1:-}" == --solo-avisos ]]; then exit 0; fi
gh workflow run publish.yml -R "$repo" --ref main -f patch=false
echo "Publicación solicitada. https://github.com/$repo/actions/workflows/publish.yml"
