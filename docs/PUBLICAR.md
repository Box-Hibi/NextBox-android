# Publicar Nextbox en GitHub

## Primera publicación

Este proceso es para **Box-Hibi**, propietario de NyxBox. Abre el [proyecto en Google Cloud Shell](https://shell.cloud.google.com/cloudshell/editor?cloudshell_git_repo=https%3A%2F%2Fgithub.com%2FBox-Hibi%2FNyxBox.git&cloudshell_git_branch=main&cloudshell_tutorial=docs%2FPUBLICAR.md). Usa la misma cuenta de Google para Cloud Shell y Firebase. Asegúrate de que la terminal muestra la carpeta del repositorio y ejecuta este comando.

```bash
bash tools/setup-nextbox.sh
```

Acepta las autorizaciones de Google y GitHub en sus páginas oficiales. Si aparece un código de inicio de sesión, introdúcelo únicamente en el servicio que te lo pidió. Si Firebase solicita aceptar sus condiciones, complétalo en la consola y vuelve a ejecutar el mismo comando.

El script verifica la cuenta de GitHub y prepara la firma, el proyecto de Firebase, el registro de Android y el permiso de envío de avisos para el flujo del propietario. No vincula una tarjeta ni solicita planes de pago. Si una etapa falla, revisa el error y repite el comando desde el mismo Cloud Shell. La firma y el identificador de proyecto se conservan.

### Respaldo indispensable

El archivo de firma queda en `$HOME/.nextbox-release/nextbox.p12` y la contraseña aleatoria en `$HOME/.nextbox-release/nextbox.password`. Descarga los dos archivos por separado desde Cloud Shell y almacénalos en ubicaciones privadas protegidas. Hazlo en la primera sesión. Evita depender exclusivamente del disco de Cloud Shell o de los secretos de GitHub. Conservar esta clave permite actualizar el mismo paquete. Nunca la envíes por chat, correo o un commit.

La clave se guarda como secreto de Actions y la huella pública como variable. El script se bloquea si detecta una firma diferente. Protege la rama principal y limita los permisos de escritura a personas de confianza, especialmente sobre `.github/workflows/`. La firma se ejecuta en una máquina separada del proceso de compilación. La cuenta de envío usa identidad federada y solo admite el repositorio, propietario, flujo y rama configurados.

Si Google deniega el permiso para modificar la política de la cuenta de servicio, usa `bash tools/setup-nextbox.sh --publicar` para continuar con la configuración Android de Firebase y la bandeja periódica. Si el permiso sigue pendiente, el flujo omite los envíos instantáneos. Cuando el administrador resuelva el permiso, ejecuta `bash tools/setup-nextbox.sh --solo-avisos` para completar el envío sin publicar otra APK.

## Comprobar la APK

Abre [Publicar Nextbox](https://github.com/Box-Hibi/NyxBox/actions/workflows/publish.yml). El proceso se inicia automáticamente al terminar el script. Cuando termine, busca **Nextbox.apk** y **SHA256SUMS.txt** en [Releases](https://github.com/Box-Hibi/NyxBox/releases). El identificador oficial es `io.github.boxhibi.nyxbox`. La prueba utiliza un identificador diferente y conserva su propia biblioteca. En la versión anterior puedes exportar una copia de tus playlists y restaurarla en la nueva. Conserva también tus archivos de música originales.

Si decides publicar sin configurar Firebase, el mismo script admite `--solo-firma`. Seguirás teniendo la bandeja y la revisión periódica. Para añadir Firebase tras esa publicación, aumenta primero la versión y el código en Gradle. No reutilices una etiqueta publicada para una APK diferente.

## Mensajes del propietario

Abre [Enviar aviso de Nextbox](https://github.com/Box-Hibi/NyxBox/actions/workflows/avisos.yml), elige **Run workflow**, rama **main**, título y mensaje. Puedes desactivar el envío instantáneo para publicar solo en el canal periódico. Espera a que termine una publicación antes de enviar otra. El contenido es público y se conserva en Git. Evita datos personales. El flujo comprueba la cuenta de quien lo ejecuta. Primero confirma el aviso en el repositorio y después intenta entregarlo a los teléfonos suscritos. Si el envío falla, el mensaje permanece en la bandeja periódica.

Para comprobarlo, instala la edición oficial. Toca la campana y habilita **Avisos en el teléfono**. Acepta el permiso de Android, cambia de aplicación y envía un aviso desde GitHub. Al tocar la notificación se abre la bandeja. La llegada depende de la conexión, los servicios de Google, el permiso y las restricciones de batería. Después de forzar la detención, vuelve a abrir la app.

## Actualizaciones siguientes

1. Aumenta `versionCode` y `versionName` en `app/build.gradle`. Usa tres números, por ejemplo `2.0.1`.
2. Comprueba el código y ejecuta **Publicar Nextbox** en **main**. Marca **Parche** solo para correcciones dentro de la misma serie.
3. El flujo comprueba la firma y publica un instalador junto a su suma SHA-256. La bandeja lee la nueva versión desde `news/feed.json`.
4. Los usuarios que activen los parches podrán descargar estos paquetes en una red sin límite de datos. El archivo es la APK completa. La instalación siempre pasa por el instalador de Android. Para una actualización mayor, la descarga también es manual.

La distribución de esta edición se realiza desde GitHub. Una publicación en Google Play requiere su propia revisión del instalador, de los permisos y de las condiciones de los servicios de música.
