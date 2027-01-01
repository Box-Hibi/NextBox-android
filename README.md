# Nextbox · Android

Reproductor para Android con interfaz en español y traducción parcial al inglés, biblioteca local y recomendaciones públicas de YouTube Music para Ecuador. Nextbox guarda el perfil, las listas y los ajustes en el dispositivo. La aplicación se inicia sin canciones de muestra ni carátulas inventadas.

[Página de Android](https://box-hibi.github.io/android/) · [Descargar Nextbox.apk](https://github.com/Box-Hibi/NextBox-android/releases/latest/download/Nextbox.apk) · [Versión oficial](https://github.com/Box-Hibi/NextBox-android/releases/tag/v2.2.1) · [Nextbox para Windows](https://box-hibi.github.io/Nextbox/) · [Publicar y enviar avisos](docs/PUBLICAR.md) · [Pruebas](docs/PRUEBAS.md) · [Licencias y créditos](CREDITOS.md)

## Nextbox 2.2.1

Pulsa **Instalar** en el aviso o en la bandeja. Nextbox comprueba la descarga y abre el instalador de Android. Si Android pide permiso para instalar desde Nextbox, concédelo y vuelve a la aplicación para confirmar. Discord vuelve mediante un enlace de Android asociado al certificado oficial. Si Chrome muestra una advertencia de seguridad, cierra la página.

En **Perfil → Nextbox Store**, vincula Discord, abre una interfaz y pulsa **Instalar**. Selecciónala en **Apariencia**. Las actualizaciones de cada diseño se instalan en la tienda. Puedes recuperar la versión anterior desde su ficha.

[Cómo diseñar y publicar interfaces con NextUI 2](docs/NEXTUI.md) · [Prisma](store/prisma-glass.json) · [Litoral](store/litoral.json)

Para Android 8.0 o posterior. Instala el APK sobre la edición oficial para conservar tus datos. El ícono oficial se llama **Nextbox**. Cuando hay dos ediciones instaladas, pulsa **Abrir Nextbox** en la [página para Android](https://box-hibi.github.io/android/) para abrir la oficial. Nextbox Prueba mantiene su propia biblioteca.

- **Nextbox Connect** permite vincular tu PC por QR o código y reproducir en Windows desde el teléfono. Recomendamos Windows 0.21.2 para ver las portadas de la cola y las playlists.
- La selección de artistas muestra imágenes y deja el botón Continuar fuera de la lista.
- La burbuja flotante se mueve por la pantalla y se oculta con dos toques.
- Replay incluye canciones de tu top sin descarga manual cuando tienes conexión. Sin conexión necesita audio guardado en el dispositivo.

El repositorio de Android conserva el código y la publicación original. El sitio [box-hibi.github.io](https://github.com/Box-Hibi/box-hibi.github.io/releases/tag/v2.2.1) distribuye una copia idéntica del APK firmado y su SHA-256. Para futuras actualizaciones, comprueba que el archivo publicado allí coincide con el de la publicación original antes de cambiar el [canal público](https://github.com/Box-Hibi/box-hibi.github.io/blob/main/news/feed.json).

## Novedades de la versión 2.0.0

- **Perfil → Datos y almacenamiento → Caché de reproducción** muestra el espacio utilizado. El valor inicial es 512 MB con cinco canciones anteriores. Puedes conservar entre cero y 25 pistas, escoger hasta 5 GB o vaciar la caché. Las descargas se guardan aparte.
- **Perfil → Reproducción** permite activar la precarga en redes medidas. Por defecto se evita gastar datos móviles en pistas que quizá omitas. El ahorro de datos detiene la precarga adicional. Cuando hay margen se prepara el inicio de las tres canciones siguientes en el orden real, incluso en aleatorio. En una red medida se solicitan hasta 192 KiB por pista, más las consultas al proveedor. En una red sin límite se intenta completar más audio cuando hay suficiente búfer. El límite de espacio y Android pueden retirar archivos. Para escuchar sin internet usa Descargas.
- **Calidad automática** tiene en cuenta la velocidad estimada, la capacidad de la conexión y los atascos recientes. Si la posición se queda fija, el servicio intenta reabrir la pista cerca del punto de interrupción. Si pierde la red espera a que vuelva. Pausar o saltar cancela la recuperación.
- **Volumen de Nextbox** se abre tocando el porcentaje junto a los tiempos o desde Sonido. El modo Juego empieza al 25 % y recuerda un valor separado. Puedes ajustar la música de fondo durante las intervenciones de Hibi. Los botones físicos se pueden asignar al volumen interno cuando Nextbox está en primer plano. Mientras juegas usa la burbuja. El foco de audio depende de Android y del juego.
- La **campana** muestra la bandeja de avisos del autor. Se revisa al abrir, al tocar la campana y periódicamente con conexión. Las alertas del teléfono y la descarga de parches son opcionales. La edición de prueba funciona con la bandeja de GitHub. La entrega por Firebase requiere que la edición se compile con el proyecto del propietario.
- **Media3** publica controles y una biblioteca navegable de archivos, favoritos y descargas. Los clientes de confianza pueden buscar y pedir música. La disponibilidad de una orden hablada en un asistente concreto depende de ese asistente.
- La sección Comunidad se retiró. En Perfil puedes aplicar temas incluidos y abrir archivos JSON. La hoja de compartir de Android permite enviar los archivos a la aplicación que elijas.

## DJ Hibi

En **Inicio → Prueba DJ Hibi → Escuchar**, la emisora elige la primera pista y abre un reproductor con el gato naranja dentro de las ondas. También puedes entrar desde el gato del reproductor normal. Usa la flecha para minimizar y la × para terminar la programación de Hibi. La pista actual sigue sonando. El botón de mezcla genera otra selección. El micrófono y el campo de texto permiten pedir una canción durante la emisión.

- **Radio** prepara cuatro pistas por adelantado en la cola. Reduce el peso de las últimas 16 canciones y separa artistas cuando hay alternativas. Un pedido de artista puede agrupar hasta cuatro de sus canciones. La lista de sugerencias se nutre de las pistas disponibles, las favoritas y el historial. Si quedan pocas opciones, se pueden buscar pistas relacionadas con la que suena. La sesión termina si no hay más canciones disponibles o al elegir otra cola.
- **Peticiones** reconoce nombres sueltos, órdenes de transporte y algunos ambientes, entre ellos «Para entrenar», «Algo tranquilo» y «Para estudiar». Los ambientes consultan playlists del catálogo en línea. Si la búsqueda no da resultados, la radio informa del problema. No hay una conversación generativa abierta.
- **Locución** usa 64 grabaciones incluidas en la APK, 32 por idioma. Hay seis saludos, cinco respuestas a pedidos, 16 presentaciones y cinco comentarios por idioma. Se recuerda la posición en cada grupo. En español, en el primer tema de cada grupo de tres, Hibi intenta preparar una presentación personalizada del siguiente tema si queda tiempo. Se omite la síntesis anticipada en equipos con poca RAM o con calidad de audio baja. Si la frase aún no está lista, entra una locución del banco. La música en línea sigue dependiendo de la conexión.
- **Mezcla** atenúa el final de la canción durante los últimos 1,4 segundos cuando hay otra pista programada. Hibi baja el volumen de la pista durante cada locución y lo recupera después. Las canciones suenan consecutivamente, sin superponer dos pistas musicales ni sincronizar sus pulsos. Los comentarios de mitad de canción se pueden desactivar en Perfil. Solo se programan en un tema de cada tres si dura al menos 105 segundos.
- **Perfil → Idiomas** permite elegir español o inglés para Hibi y los comandos de voz. El idioma de la interfaz se puede cambiar por separado. La versión inglesa cubre la navegación principal y el reproductor de radio. Parte de los ajustes y los mensajes de Android siguen en español.
- **Perfil → DJ Hibi → Descargar dictado local** instala el modelo pequeño de Vosk para el idioma seleccionado. Se valida el archivo antes de descomprimirlo en el almacenamiento privado. Vosk usa los tonos suaves incluidos en la aplicación. Con el reconocimiento de Android los sonidos dependen del teléfono. Solo se escucha al pulsar el micrófono. Cerrar, minimizar o pasar a otra aplicación detiene la escucha. La radio sigue en el servicio de reproducción. Las búsquedas en línea envían el texto del pedido al proveedor de música.

## Letras

El reproductor consulta fuentes en paralelo y acepta la primera letra con marcas de tiempo que cumpla los requisitos de la fuente. Cuando conoce la duración, LRCLIB descarta la sincronización de una versión que difiera más de cuatro segundos. Unison permite convertir TTML compatible a LRC con marcas de palabra. Si solo hay texto, el usuario puede leerlo sin sincronización o importar LRC. Las letras ya guardadas se conservan. El botón de recarga permite buscar otra versión.

En **Letra → Aa**, adelanta o atrasa la letra en pasos de 0,1 segundos. Toca la cifra central para volver a cero. El ajuste es por canción. Al ocultar la cabecera, el área de texto mantiene su tamaño.

## Primeros pasos

1. Elige un nombre opcional en la bienvenida. Puedes cambiarlo después en **Perfil**.
2. En **Inicio**, desliza la portada destacada o toca una canción de **Selección rápida**. El botón de actualización vuelve a consultar el catálogo. Las secciones disponibles dependen de la respuesta de YouTube Music. La selección pública puede diferir de la de tu cuenta.
3. En **Buscar**, elige una canción, un vídeo, un artista, un álbum o una lista. También puedes pegar una URL pública compatible. **Mi música** busca en tu colección. Para añadir archivos del teléfono, abre **Biblioteca → +**.
4. Toca el minirreproductor. Desliza la portada hacia un lado para cambiar de pista, hacia arriba para abrir **A continuación** y hacia abajo para minimizar. Arrastra el asa de una canción para reordenar la cola.
5. Mantén pulsada la portada para abrir **Personalizar**. Compara las ocho vistas previas y toca una para aplicarla. Prueba los botones **Cristal**, **Cuadrado** y **Aro** y las barras **Onda**, **Luz** y **Tramos**. También puedes editar el fondo, la presentación de Inicio y el movimiento.
6. Abre **Letra** y toca **Aa** para ajustar el tamaño, la alineación y la animación. Toca una línea con marca de tiempo para escucharla. Puedes importar un archivo LRC y corregir el desfase.
7. Para un tema compatible, alterna **Canción** y **Vídeo**. Algunas publicaciones solo muestran una imagen fija. Usa **Buscar videoclip** en el menú de la canción para elegir otro resultado.
8. **Perfil → Reproducción** reúne velocidad, calidad, ahorro de datos, omisión de silencios, resolución de vídeo y temporizador. **Sonido** permite ajustar el ecualizador, los graves y la virtualización cuando el dispositivo los admite.

Al añadir una pista a favoritos, el gato enamorado aparece unos instantes. El gato dormido acompaña el temporizador. **Personalizar → Movimiento → Sin animación** reduce los efectos de la interfaz.

## Música en línea y sin conexión

- Inicio combina secciones públicas de YouTube Music y listas de éxitos del país. Los carruseles personales de escuchas y listas se muestran por separado. Al actualizar se conserva la última selección disponible. La primera carga necesita internet.
- La búsqueda usa NewPipe Extractor. Puedes elegir YouTube Music, SoundCloud o Bandcamp en los filtros. Algunas búsquedas de canciones y colecciones prueban también la búsqueda general de YouTube. La radio de una canción de YouTube consulta la cola relacionada en YouTube Music.
- Media3 reproduce archivos locales, audio HTTPS progresivo y vídeo compatible. El segundo reproductor silenciado intenta cargar primero una pista de vídeo y después una combinada. Si ambas fallan, el principal sigue reproduciendo el audio. El catálogo puede exigir una cuenta, cambiar su formato o carecer de transmisiones compatibles.
- Máxima elige la mayor tasa de bits declarada de las variantes de audio compatibles. El ahorro de datos prefiere una tasa inferior y vídeo de 360p. Las resoluciones 360p, 720p y 1080p son preferencias. La fuente y los códecs del teléfono determinan la calidad efectiva.
- La sesión del sistema y el widget ofrecen controles de reproducción. Los límites de batería de Android pueden afectar al servicio en segundo plano.
- Guarda únicamente música que tengas permiso de descargar. Las descargas privadas se procesan una por vez, hasta 350 MB por archivo. Mantén abierta la app hasta que terminen. Si falta la letra de un tema compatible, se solicita a YouTube Music por identificador. La traducción opcional entrega el texto al servicio de Android o a la aplicación elegida. Las copias JSON incluyen metadatos, preferencias y listas. Guarda aparte los archivos de audio.

## Importar playlists

En **Biblioteca**, pulsa el botón de enlace junto a la lupa para importar. El signo + sigue permitiendo crear playlists. Se admiten enlaces públicos de YouTube, YouTube Music, SoundCloud y Bandcamp.

También puedes pegar una dirección de playlist de `open.spotify.com` o `music.apple.com`. Se leen las canciones visibles de la página pública. La búsqueda comprueba el título y el artista contra el catálogo reproducible de Nextbox y conserva el orden de las coincidencias. Puedes detener la búsqueda y usar los resultados encontrados, revisar el nombre o editar la portada antes de guardar. El proceso no transmite audio de Spotify o Apple, no inicia sesión y no sincroniza cambios futuros. Las vistas públicas pueden estar incompletas, cambiar de formato o dejar de funcionar. Las playlists privadas y los enlaces acortados no se admiten. La recuperación de copias JSON sigue en Perfil.


## Compilar

El flujo [Nextbox Android](.github/workflows/nyxbox.yml) prepara los motores y el banco de voz. Para reproducir la compilación de prueba utiliza JDK 21, Gradle 8.14.3, SDK 36, Build Tools 36.0.0, NDK 27.0.12077973 y Node 22. Después de instalar los requisitos, sigue los pasos de preparación de voz y comprueba que el directorio de voces contenga 66 archivos WAV.

```bash
node tools/prepare.mjs
# Generar las locuciones con las dependencias y el modelo fijados en el flujo de Android.
python3 tools/voicebank.py
gradle -PnyxPreview -PnextboxTest :app:assembleDebug :app:assembleDebugAndroidTest
```

La compilación de prueba usa `io.github.boxhibi.nyxbox.preview.nextbox.connect38`. La edición oficial conserva `io.github.boxhibi.nyxbox` y requiere una firma permanente. Ambas se instalan por separado. El mínimo declarado es Android 8.0. Usa una versión actualizada de Android System WebView.

## Arquitectura

| Componente | Responsabilidad |
| --- | --- |
| MainActivity | WebView con recursos locales, selector de documentos, gestión de ventanas, mensajes entre interfaz y servicio y superficie de vídeo. |
| Deck | Servicio Media3, ExoPlayer, cola, sesión, efectos, descargas en serie y registro de escucha. |
| Hibi, HibiRadio, HibiWords, HibiMic, HibiClips, LocalDictation, HibiVoice y Dora | Programación de radio, reconocimiento por toque, banco de voz bilingüe y síntesis local con ONNX Runtime. |
| LyricSearch | Solicitudes concurrentes de letras, conversión de TTML y créditos. |
| ShareExport y ShareFile | Archivos JSON de solo lectura para el selector de Android. |
| Mixer y FloatControls | Volumen independiente y mandos flotantes. |
| SongCache y NetworkPolicy | Almacenamiento temporal, precarga y detección de bloqueo. |
| LibraryBridge | Búsqueda y catálogo Media3. |
| News, NewsPush y Updates | Bandeja, suscripción opcional y verificación de actualizaciones. |
| MusicFeed | Lectura de secciones públicas, colecciones y radio de YouTube Music. |
| Catalog | Búsqueda de metadatos, resolución temporal de transmisiones y consulta de letras. |
| Vault | Archivos elegidos con el selector de Android, arte local, descargas y limpieza de las pistas de demostración de versiones anteriores. |
| NowWidget | Mandos de reproducción desde la pantalla de inicio de Android. |
| assets | Interfaz en HTML, CSS y JavaScript. Usa iconos SVG y carátulas del proveedor o del archivo elegido. |

## Privacidad

Nextbox consulta el catálogo web sin iniciar sesión mediante una integración no oficial. No admite sincronización de cuentas. Usa el estado de la conexión para limitar la precarga. La caché es temporal y las descargas son independientes. Al cargar Inicio, buscar o reproducir en línea se contacta al proveedor elegido y a sus servidores de contenido. Las carátulas remotas también requieren conexión. La búsqueda de letras comparte el título, el artista y la duración con LRCLIB, el identificador de vídeo con YouTube Music y Unison, o el título y artista con Unison cuando no existe ese identificador. Si faltan resultados, lyrics.ovh recibe título y artista. Las copias JSON pueden contener rutas de documentos, datos de la biblioteca y letras. Guárdalas en un lugar privado. No se incluyen claves de servicios ni de firma en este repositorio.

La bandeja consulta el archivo público de GitHub. Si activas las alertas instantáneas en una edición configurada, el servicio de Firebase registra la instalación para entregar los mensajes del canal general. El flujo de avisos no incluye tu historial musical, favoritos ni nombre de perfil. Puedes desactivar las alertas en la campana.
