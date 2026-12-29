# Nextbox 2.1.0-beta.30

La rama de prueba es `nextbox-beta`. La aplicación conserva el paquete `io.github.boxhibi.nyxbox` y usa el código de versión 43. El APK firmado queda como archivo privado de Actions durante dos días. Si el almacenamiento de artefactos falla, el flujo guarda la misma compilación en un borrador privado. No se publica una actualización para los usuarios.

## Cambios de la beta 30

- Perfil → Nextbox Store → Vincular Discord. Tras autorizar en el navegador, vuelve a la tienda. Si Android no vuelve automáticamente, pulsa «Abrir Nextbox». El catálogo se carga al entrar y se actualiza cada minuto mientras la tienda está visible y no se está buscando.
- El primer catálogo se publicará por separado. Comprueba la vista vacía con Discord vinculado y usa Desvincular Discord para volver a la pantalla de acceso. El vínculo no publica música ni requiere unirse a un servidor.

## Cambios de la beta 29

- Inicio permite hasta 24 vídeos musicales, 20 álbumes y colecciones, 18 canciones de selección rápida y 16 de descubrimiento. Las filas adicionales dependen del catálogo. Las búsquedas complementarias se omiten en redes medidas y en los modos de ahorro.
- Perfil → Apariencia → Interfaz → Nextbox Store. El catálogo está vacío y el acceso con Discord se mantiene cerrado hasta configurar el servidor. La publicación de actividad musical requiere además el SDK oficial. Consulta la [guía de activación](../store/README.md).

## Cambios de la beta 28

- Inicio en la vista Nextbox con recomendaciones disponibles. Desliza la portada, toca el logo de perfil o la campana y comprueba los accesos a Explora y Radio mundo. DJ Hibi permanece en el carrusel. Los modos rápido y verde mantienen su distribución.
- Los paneles comunes se cierran con la barra superior, un deslizamiento hacia abajo, el exterior o Atrás. Las acciones de cancelar y las flechas de edición siguen disponibles.
- Campana → Novedades de la beta muestra una vista de la versión instalada sin simular otra actualización. Usa Sin leer o Todas y abre las preferencias con los controles de la esquina superior derecha.
- Perfil → Nextbox Connect. El contrato de la PC está en [NEXTBOX-CONNECT.md](NEXTBOX-CONNECT.md). Las acciones de PC aparecen al conectar. Para una canción abre su menú y pulsa Nextbox Connect.
- Compartir playlist → Exportar archivo .nextbox. El destinatario puede importarlo desde Perfil → Aplicación → Abrir playlist o tema. También acepta JSON anterior. Los enlaces que superan el límite ofrecen el archivo. Una lista de más de 1.000 pistas o 500.000 bytes se divide en partes. Se omiten archivos locales sin enlace público.

### Preparación de la distribución futura

La rama de pruebas no publica avisos, APK ni playlists en servicios abiertos. La actualización pública requiere un origen accesible sin credenciales. Para mantener el código privado, usa un repositorio de distribución público de Box-Hibi y compila la edición estable con `-PnextboxReleaseRepo=Box-Hibi/NOMBRE`. Mantén el mismo paquete y firma y aumenta versionCode. No actives esa propiedad en la beta. Los clientes anteriores sin este panel necesitarán instalar una versión compatible.

Publica Nextbox.apk en una release vX.Y.Z del repositorio de distribución. Prepara news/X.Y.Z.json con una lista notes de hasta ocho textos y una portada opcional news/X.Y.Z.webp. Ejecuta tools/notices.mjs release con VERSION, CODE, DIGEST (SHA-256 hexadecimal del APK) y NEXTBOX_RELEASE_REPO. Publica el feed y la portada en main del mismo repositorio de distribución cuando el APK ya esté disponible. La aplicación conserva los controles de firma, versión y hash. Al abrirse consulta la caché y refresca si han pasado 15 minutos. Más tarde aplaza ese código 24 horas y la campana sigue disponible.

Los enlaces cortos públicos son opcionales. Integra playlistRoutes de tools/playlist-worker.mjs en el Worker existente indicado en ShareLinks.HOST, con el manejador previo como tercer argumento para las rutas antiguas. Configura LISTS (KV) y LIST_RATE (limitador por IP), revisa cuotas y privacidad y prueba POST /v2/list, GET /v1/item/:id y /s/:id. Solo después compila con -PnextboxShortLinks. Se requiere confirmación antes de publicar y las copias caducan a los siete días. Sin esa configuración, usa archivos o transferencia local.
## Cambios de la beta 27

- En Apariencia → Interfaz, prueba la gota y activa Liquid Glass máximo. El interruptor viene apagado. Se conservan las preferencias de desenfoque y navegación flotante.
- El modo ligero, el contraste alto y la interfaz verde suspenden el efecto. Sin animación, el arrastre es directo.
- Las filas conservan las reacciones, el menú, la marca verde y el progreso. Toca Seleccionar para descargar las canciones que faltan o borrar las copias guardadas. Una misma descarga se cuenta una vez aunque la canción aparezca varias veces.
- Quitar de lista y Borrar descargas son acciones independientes. Los archivos originales del teléfono quedan fuera del borrado de descargas.

## Cambios de la beta 26

- En Biblioteca → Descargas, pulsa Seleccionar, marca canciones y elige Borrar descargas. Se conservan las playlists y los favoritos. El editor de playlists distingue entre quitar de la lista y borrar la copia del dispositivo.
- El icono de descarga inicia la operación con un toque. El de la papelera elimina la copia privada con un toque. El límite a redes sin consumo medido sigue disponible en Datos y almacenamiento. Guarda únicamente música que tengas autorización para descargar.
- La lectura del perfil, la recuperación del historial, el orden de la cola y la restauración de playlists tienen nuevas comprobaciones. Las listas antiguas conservan sus carpetas al combinar copias.
- El visualizador calcula el espectro fuera del hilo de audio. Diagnóstico local muestra los vacíos de salida, las recargas del búfer y las interrupciones de foco durante la sesión. Son contadores del reproductor. No identifican por sí solos un fallo del enlace Bluetooth.
- En Reproducción puedes cambiar el salto automático de pistas inaccesibles sin conexión. Si eliges una pista manualmente, el reproductor espera la red. El límite de precarga se aplica también a las transiciones remotas.

## Cómo probar

1. Abre la ejecución de Nextbox Beta del commit que quieras comprobar y verifica compilación, interfaz, firma, actualización y entrega. Instala el APK sobre la beta 25 sin desinstalar. Conserva una copia de tu biblioteca hasta comprobar los datos. La referencia firmada para la prueba de actualización es el APK del borrador privado de la beta 25.
2. Abre Perfil → Nextbox Replay. Prueba los años disponibles, toca un mes y vuelve a Todo el año. El resumen usa los segundos ya registrados por el reproductor en el teléfono. No reconstruye periodos anteriores al registro. La radio en directo y las sesiones privadas no suman tiempo. Compartir abre el selector de Android con el periodo, tiempo, artista principal y hasta tres títulos con artista.
3. En Perfil → Centro legal y privacidad revisa los permisos, el aviso de la beta, los créditos y la GPL sin conexión. Marcar como leído es opcional. Solicitar revisión abre un borrador local y permite escoger la aplicación y el destinatario. El distribuidor debe proporcionar un medio de contacto a sus probadores.
4. En modo avión comprueba la biblioteca y los archivos guardados. La beta usa el catálogo de radio incluido en el APK. Las emisoras en directo requieren conexión. Las consultas de novedades y parches a archivos privados de GitHub quedan suspendidas. Las alertas opcionales de Firebase son independientes.

## Pruebas de la Beta 14

En Flow prueba la mezcla diaria y los filtros por metadatos. En segundo plano Para ti, Sin conexión y Mezcla diaria reutilizan pistas de la cola con cuatro o más distintas. Usa reproducción normal. El servicio mantiene hasta cinco pistas atrás al ampliar la cola.

En Biblioteca fija playlists, asígnales carpetas y recupera hasta diez de la papelera local, excluida de las copias. Prueba la pausa por hora, el ritmo de Hibi, AMOLED, contraste y la portada durante cambios rápidos.

## Pruebas de la Beta 13

En Inicio abre Nextbox Flow. Compara Para ti, Descubrimiento y Sin conexión. Guarda la selección o descarga lo que falte. En reproducción normal, la interfaz solicita más pistas al acercarse al final si tiene candidatas. Modificar la cola, activar aleatorio o repetir termina la ampliación. La cápsula usa estadísticas fuera del historial reciente. Volver a escuchar rescata omisiones disponibles. Estas dos selecciones son finitas.

En Reproducción prueba Modo juego y restaura los ajustes. En Gestionar descargas filtra los archivos fuera de tus listas. Replay compara periodos con datos. Hibi reconoce más nombres y el widget reutiliza hasta ocho miniaturas. Comprueba consumo y pronunciación en un dispositivo real.

## Cambios para probar en la Beta 12

- **Biblioteca.** Abre una playlist y toca la lupa. Busca por canción, artista o álbum. El filtro Sin conexión muestra los elementos de tu biblioteca local y tus descargas. Para editar el orden manualmente, borra el filtro y utiliza las flechas. Puedes ordenar toda la playlist por título, artista o duración, quitar entradas con el mismo identificador y deshacer cambios. Solo Guardar orden modifica la playlist. Al cerrar se descartan los cambios pendientes. Las repeticiones intencionales se conservan cuando añades otra canción.
- **Importar CSV.** Se admiten comas, punto y coma o tabuladores, así como campos entre comillas. Las coincidencias automáticas requieren que el título normalizado corresponda y, si la fila tiene artista, que también coincida. Toca un título para revisar opciones. El control de búsqueda en línea consulta como máximo 50 filas pendientes por lote. Para cada fila sin coincidencia puedes elegir una alternativa o volver a buscarla. El archivo conserva su orden aunque las coincidencias lleguen después. Al guardar puedes mantener canciones repetidas.
- **Letras.** Toca la lupa, busca una frase y elige una línea sincronizada para ir a ese instante. En una letra sin tiempos puedes encontrar frases. Para ajustar una letra con tiempos, toca Aa → Sincronizar con un toque y elige la línea que suena. El ajuste se guarda por canción. Toca el valor en segundos para restablecerlo. Se interpreta también el desfase del archivo LRC en el widget. Una consulta fallida conserva el texto guardado.
- **Vídeo.** En las opciones del videoclip puedes adelantar o retrasar la imagen en pasos de 0,1 y 0,5 segundos, o restablecerla. El ajuste se guarda para cada pareja de canción y vídeo. Si el vídeo en línea se queda cargando en primer plano, se intenta otra fuente tras 16 segundos. Si falla, se cierra el vídeo y el audio queda a cargo del reproductor principal.
- **Sonido.** Guarda tu ecualización con el botón junto a Mezcla A o B. Toca el nombre para recuperarla. Restablecer sonido desactiva los efectos y conserva ambas mezclas. Las copias completas incluyen esas mezclas. Las bandas y los efectos disponibles dependen del teléfono y de la salida elegida.

El flujo de pruebas genera un clip de color sin audio dentro del APK de instrumentación. Para repetir la prueba de almacenamiento con vídeo localmente, usa el paso de generación de `check-sync.mp4` del flujo antes de compilar las pruebas. El flujo comprueba que ese archivo quede fuera del instalador firmado.

## Funciones incorporadas en la Beta 11

- En el reproductor, la zona más tenue que sigue a la posición actual muestra hasta dónde se ha cargado esta canción. El contador de caché puede incluir audio de las siguientes. La barra de posición también indica el tiempo actual y la duración al lector de pantalla.
- Abre **A continuación → Sugerencias**. Añade una recomendación después de la canción actual o al final. En aleatorio se conserva el orden de las demás canciones y crear una playlist guarda el orden que ves. Prueba también a entrar en Radio y regresar, o cerrar y volver a abrir Nextbox. La cola guarda su orden aleatorio en el teléfono. Si la red se interrumpe, la cola consulta las canciones completas de la caché que aún existan, incluso con la precarga en cero. Los fragmentos no cuentan como canciones completas. La caché es temporal y puede vaciarse. Usa Descargas para conservar música.
- Pulsa **Ocultar de recomendaciones** y revisa **Perfil → Recomendaciones → Canciones ocultas**. Toca una canción para permitir que vuelva a aparecer. Las selecciones automáticas de DJ Hibi respetan las exclusiones. Una canción añadida manualmente se conserva. Los nombres de canciones ocultas en versiones anteriores pueden no estar disponibles.
- En **Reproducción → Temporizador**, prueba los minutos personalizados, sumar cinco minutos, cancelar o esperar el final. Si activas el fundido, el volumen de Nextbox baja en los últimos 20 segundos de la cuenta por minutos. Tu nivel de música y el del modo Juego se conservan. El modo de fin de canción pausa al cambiar de pista y no usa ese fundido.
- Desde **Datos y almacenamiento**, elige una copia de Nextbox. Tras ver el contenido puedes cancelar, importar solo playlists y favoritos o combinar todo. La vista previa caduca a los cinco minutos y no escribe fotos al abrirse. Los totales cuentan entradas del archivo, incluidas posibles repeticiones. La combinación completa puede sobrescribir ajustes, perfil y letras. Los archivos de música locales y sus permisos no viajan en la copia.
- En **Diagnóstico local** revisa el tipo de red y la precarga. Compartir abre el selector de Android. La app no añade títulos, perfil ni enlaces de canciones a ese informe.

## Descargas de playlists

- En Perfil → Datos y almacenamiento o al confirmar una descarga, activa «Solo redes sin límite» para que las descargas de audio esperen cuando Android indique que la red es de uso medido. El ajuste se conserva al cerrar la aplicación. La reproducción, las búsquedas y las portadas de la interfaz pueden seguir utilizando datos. Los paquetes ya enviados durante un cambio de red pueden generar consumo.
- Prueba a guardar una playlist autorizada con pistas repetidas. Solo se añaden una vez y se omiten las ya guardadas o en cola. En Biblioteca puedes pausar y reanudar el grupo y desplegar las filas ocultas. Una pausa manual permanece hasta que elijas reanudar.
- Si pierdes la red durante la descarga, espera a que Nextbox indique que está esperando conexión. Al volver a una red permitida, la cola continúa mientras el servicio esté activo o al abrir la app. Se reutilizan los fragmentos si el proveedor confirma la misma versión y admite continuar por rango. Las pistas completas de la caché pueden guardarse sin solicitar el audio de nuevo.
- Las pruebas simulan la política de red y verifican la cola en Android. Conviene probar con una operadora real, una conexión Wi-Fi de uso medido y una sin límite antes de distribuir la versión.

## Audio, historial y consumo de datos

- Reproduce una descarga con la sesión privada activa. Pausa, sal del modo privado y vuelve a reproducir desde el inicio. Minimiza la app. Al regresar, revisa el historial y el tiempo en Replay. Solo debe sumarse el tramo escuchado fuera del modo privado. Una pausa, un salto y un bloqueo de red no deben sumar el tiempo sin sonido.
- En Reproducción → Caché de reproducción elige de cero a cinco canciones. La pantalla actualiza los segundos de búfer y la cantidad de audio almacenado. En A continuación comprueba las descargas, las pistas completas y los fragmentos. Sin conexión puedes elegir la siguiente pista disponible en el orden de la cola.
- La precarga con datos móviles es opcional. Con margen de búfer puede preparar 192 o 384 KiB de audio por canción. Ese límite se refiere al inicio de cada pista en caché. La canción actual, las consultas de catálogo y el tráfico de red adicional se contabilizan aparte. El modo Ahorro pausa la precarga. La restricción de datos en segundo plano de Android la bloquea en redes medidas.
- En un teléfono, cambia de Wi-Fi a datos y regresa con la pantalla apagada. Repite en modo Ahorro y comprueba el consumo de Nextbox en Android. Las pruebas con redes simuladas y audio local no miden el consumo de una operadora, batería ni rendimiento en un equipo físico.

## Disponibilidad de funciones

La aplicación usa valores locales si Firebase no está configurado. Con Firebase consulta Remote Config al iniciar el servicio y al volver al primer plano, con un intervalo de una hora tras una consulta correcta y un mínimo de cinco minutos tras un fallo. Conserva los últimos valores activados si no hay red. El inicio de la reproducción no espera a la respuesta.

Los parámetros siguientes son opcionales. Esta compilación no publica valores en Firebase.

- `nextbox_paused_features` es texto. Se deja vacío para el funcionamiento normal. Acepta una lista separada por comas con los identificadores `streaming` (audio remoto y precarga), `downloads` (nuevas descargas y cancelación de las activas), `video` (vídeos en línea), `radio` (emisoras en directo) y `lyrics` (búsqueda de letras). Los identificadores desconocidos se ignoran.
- `nextbox_min_online_version` es un número entero. El valor predeterminado es 0. Si es superior al código instalado se suspenden esas cinco funciones. No es la versión escrita con puntos.
- `nextbox_notice` es texto breve, hasta 300 caracteres. Aparece en Perfil y Estado de servicios. No incluyas datos personales, secretos o HTML.

Para una prueba controlada en la consola Firebase, abre Remote Config y revisa primero los valores existentes. Limita los valores experimentales a la versión 2.1.0-beta.14 de la app Android y conserva los valores predeterminados para el resto. Revisa los cambios antes de publicar. Ejemplo de prueba con dos funciones en pausa, `video,radio`. Para reactivarlas restablece los valores anteriores y vuelve a publicar. Verifica el resultado en Perfil → Centro legal y privacidad → Estado de servicios tras la siguiente consulta.

Estos controles afectan a clientes compatibles que reciben la configuración. No desinstalan la aplicación, no eliminan archivos ni anulan las copias antiguas. No desconectan la búsqueda del catálogo, las portadas ni otros servicios. La disponibilidad de los proveedores sigue siendo independiente.

## Código correspondiente

En la misma ejecución de Actions abre el commit, después Browse files → Code → Download ZIP. Conserva el código exacto junto al APK y facilita ese código y los avisos de las dependencias a los destinatarios de la beta. El acceso privado al repositorio no da acceso automático a quien reciba un APK. Antes de redistribuir, revisa los permisos sobre contenidos, modelos, datos y dependencias.

El flujo `.github/workflows/nextbox-beta.yml` describe los pasos de compilación con JDK 21, Android SDK 36, NDK 27.0.12077973 y Gradle 8.14.3. Ejecuta la preparación de recursos de `tools/prepare.mjs` y `tools/voicebank.py` con las dependencias y comprobaciones del flujo. Después compila con `gradle -PnyxPreview -PnyxProduction :app:assembleRelease`. Para una instalación independiente utiliza tu propia firma y tu propio proyecto de Firebase, o compila sin su configuración. La clave de publicación y las credenciales de administración no se distribuyen.
