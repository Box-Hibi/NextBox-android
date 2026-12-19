#!/usr/bin/env bash
# Isolated owner-account simulation. Never authenticate or call an external service.
set -euo pipefail
set +x
umask 077
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export HOME="$work" PATH="$work:$PATH"
cat > "$work/gh" <<'MOCK'
#!/usr/bin/env bash
set -eu
case "$1 $2" in
  'auth status') ;;
  'api user') echo Box-Hibi ;;
  'api repos/Box-Hibi/NyxBox') echo '{"permissions":{"admin":true},"default_branch":"main","id":1,"owner":{"id":2}}' ;;
  'api repos/Box-Hibi/NyxBox/actions/secrets') if [[ -s "$HOME/p12" ]]; then echo NEXTBOX_P12; fi ;;
  'api repos/Box-Hibi/NyxBox/actions/variables') if [[ -s "$HOME/cert" ]]; then cat "$HOME/cert"; fi ;;
  'secret set')
    case "$3" in
      NEXTBOX_P12) base64 -d > "$HOME/p12" ;;
      NEXTBOX_PASSWORD) cat > "$HOME/pw" ;;
      NEXTBOX_GOOGLE_SERVICES) jq -e '.client[0].client_info.android_client_info.package_name=="io.github.boxhibi.nyxbox"' >/dev/null ;;
      *) exit 1 ;;
    esac ;;
  'variable set') if [[ "$3" == NEXTBOX_CERT ]]; then printf '%s' "$7" > "$HOME/cert"; fi ;;
  'workflow run') [[ "$*" == 'workflow run publish.yml -R Box-Hibi/NyxBox --ref main -f patch=false' ]]; echo ok >> "$HOME/runs" ;;
  *) exit 1 ;;
esac
MOCK
cat > "$work/npx" <<'MOCK'
#!/usr/bin/env bash
set -eu
case "$3" in
  --version|projects:create) ;;
  login:list) echo '{"result":[{}]}' ;;
  projects:list|apps:list) echo '{"result":[]}' ;;
  apps:create) echo '{"result":{"appId":"mock"}}' ;;
  apps:sdkconfig) jq -n --arg project "$7" '{project_info:{project_id:$project},client:[{client_info:{android_client_info:{package_name:"io.github.boxhibi.nyxbox"}}}]}' > google-services.json ;;
  *) exit 1 ;;
esac
MOCK
cat > "$work/gcloud" <<'MOCK'
#!/usr/bin/env bash
set -eu
if [[ "$*" == "projects describe "* ]]; then echo 123; fi
if [[ "$*" == *"providers update-oidc"* ]]; then [[ "$*" == *"assertion.actor_id=='2'"* && "$*" == *"avisos.yml@refs/heads/main"* ]]; fi
MOCK
chmod +x "$work/gh" "$work/npx" "$work/gcloud"
bash tools/setup-nextbox.sh
first=$(cat "$work/cert")
bash tools/setup-nextbox.sh --solo-firma
[[ "$(cat "$work/cert")" == "$first" && "$(wc -l < "$work/runs")" == 2 ]]
actual=$(keytool -exportcert -alias nextbox -keystore "$work/p12" -storepass:file "$work/pw" | sha256sum | cut -d' ' -f1)
[[ "$actual" == "$first" ]]
echo 'distinta' > "$work/cert"
if bash tools/setup-nextbox.sh --solo-firma; then exit 1; fi
[[ "$(wc -l < "$work/runs")" == 2 ]]
echo "OK: PKCS12, contraseña, huella, repetición sin rotar y bloqueo por huella diferente"
