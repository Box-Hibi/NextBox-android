# Activar Nextbox Store

La beta 30 usa `https://nextbox-store.onrender.com`. Para compilar sin servicios externos usa `-PnextboxStore=`. En ese caso, en Perfil → Apariencia → Interfaz se ve la tienda bloqueada. Las dos interfaces incluidas siguen disponibles. La vinculación requiere una cuenta de Discord. La pertenencia a un servidor no se comprueba. Mostrar música se habilita por separado.

## Servidor y acceso

Si el servicio ya está creado, configura sus variables desde Environment en Render y omite la creación del Blueprint. En el primer despliegue sin credenciales, solo funciona GET /health, que indica configured=false. El resto de las rutas responde 503. Configura todas las variables a la vez antes de activar la tienda.

1. Crea un bucket privado en Cloudflare R2. Genera credenciales de lectura y escritura limitadas a ese bucket. Configura el borrado de objetos bajo `sessions/` a los 31 días. No actives acceso público.
2. Registra Nextbox en el portal de Discord. Usa el Application ID como `DISCORD_CLIENT_ID`. Guarda `DISCORD_CLIENT_SECRET` solo en Render.
3. En Render crea un Blueprint de la rama de prueba con la ruta `store/render.yaml`. Reserva el nombre de servicio disponible y usa su URL HTTPS, sin barra final, como `STORE_ORIGIN`. Completa `R2_ACCOUNT` (ID de cuenta), `R2_BUCKET` (nombre), `R2_KEY` (Access Key ID) y `R2_SECRET` (Secret Access Key). Usa Node 22 o posterior. El proceso necesita una sola instancia porque mantiene en memoria las autorizaciones pendientes durante cinco minutos y los comprobantes de retorno durante 90 segundos.
4. En OAuth2 registra exactamente la URL de origen seguida de `/oauth/discord`. La autorización solicita `identify`. Nextbox descarta el token de Discord tras leer el perfil. El servidor guarda el ID, nombre y caducidad durante 30 días bajo una clave derivada de la sesión. Desvincular elimina la sesión con conexión. Si falla la petición, el teléfono borra su copia y la sesión remota caducará.
5. Verifica que `GET /health` responda 200 y que `GET /catalog` sin sesión responda 401. Para cambiar de servicio compila Android con `-PnextboxStore=https://TU-SERVICIO.onrender.com` usando el dominio real en minúsculas. Para Actions también puedes definir la propiedad pública `nextboxStore` en gradle.properties en la raíz. No incluyas claves privadas en Android, Git o el chat.
6. Abre Perfil → Nextbox Store y vincula Discord en el navegador. Tras volver a la app, comprueba la vista vacía. Al desvincular se oculta el catálogo. Las interfaces que ya se instalaron permanecen en el dispositivo. Se guardan en el almacenamiento local de la vista web y no forman parte de las copias de música.

## Publicación posterior en R2

La ausencia de `catalog.json` equivale a un catálogo vacío. Cuando haya diseños, sube primero cada paquete a `packages/<id>/<version>.nextui` y después reemplaza `catalog.json`. Ambos son JSON UTF-8 de menos de 500 000 bytes. El catálogo contiene un array `items` de hasta 100 entradas ordenadas de más reciente a más antigua. Cada entrada contiene los cuatro campos comunes, una descripción opcional de hasta 320 caracteres y una puntuación numérica opcional `popularity`. Para actualizar incrementa la versión.

| Campo del paquete | Valor |
| --- | --- |
| id | 1 a 40 letras minúsculas, cifras, guiones o guiones bajos |
| name | Nombre visible de hasta 55 caracteres |
| version | Entero positivo |
| accent | Color hexadecimal de seis dígitos precedido por # |
| format | nextui-1 |
| sections | Lista ordenada sin repeticiones de old, discover, picks, clips, shelves, more y genresGrid. Las omitidas van al final |
| shortcuts | Lista sin repeticiones de explore, openWorld, pcOpen, inbox, looks o dj |
| navigation | home, search, library y user en el orden deseado, los cuatro una vez |
| icons | classic, fine o bold |
| density | roomy, normal o tight |
| player | ripple, turntable, green, round, frost, immersive, classic, vinyl, poster, disc o compact |

Los cuatro primeros campos deben coincidir con el catálogo. Solo se admiten controles integrados. El cliente ignora propiedades ajenas al formato. La tienda consulta al entrar y cada minuto mientras esté visible, conectada y sin una búsqueda en curso. Actualizar un paquete requiere tocar Actualizar. Para instalar otra interfaz al llegar a 60 hay que eliminar una instalada.

## Actividad musical opcional

La APK de prueba no incluye el SDK de Discord. Hay un adaptador JNI experimental en `discord/` que requiere compilar y validar con el SDK oficial para Android compatible con Rich Presence. Registra el recurso gráfico `nextbox`. Integra el SDK y su inicialización Android según la versión elegida. Usa CMake con el toolchain del NDK por ABI y configura `NEXTBOX_APP_ID`, `DISCORD_INCLUDE` y `DISCORD_LIBRARY` (ruta al binario nativo). Empaqueta libnextbox_presence.so y sus bibliotecas de ejecución en app/local/jni por ABI. Comprueba en un teléfono con Discord que la cuenta activa sea la esperada y que aparezcan logo, título, artista y tiempo al activar la opción. Verifica pausa, salto, privacidad, desvinculación y retorno desde segundo plano. La actualización depende del ciclo de vida de la vista Android. No se ha probado la presencia en segundo plano.

## Pruebas

Desde la raíz ejecuta `node --test store/test.mjs`. Usa almacenamiento y respuestas de Discord simulados en memoria. La prueba de interfaz en Chrome instala y quita un paquete temporal. Ninguna prueba publica un diseño.
