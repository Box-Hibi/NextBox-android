# Nextbox · Licencia y atribuciones

El código de Nextbox se distribuye con la GNU General Public License v3. Para esta beta privada, solicita al distribuidor el código fuente correspondiente a tu versión, las instrucciones de compilación y los avisos de terceros. La licencia completa se puede consultar sin conexión en el Centro legal.

## Bibliotecas y recursos

El ícono, el trazado inicial y los estados animados del gato adaptan los vectores proporcionados por el responsable del proyecto. La navegación se inspira en [Mochy Music](https://github.com/realidkroo/Mochy-Music) de realidkroo. La app utiliza [AndroidX Media3](https://github.com/androidx/media), [NewPipe Extractor](https://github.com/TeamNewPipe/NewPipeExtractor/tree/v0.27.1) y [LRCLIB](https://lrclib.net/). No hay afiliación con estos proyectos ni con las plataformas musicales. Respeta las condiciones de cada proveedor y los permisos de los titulares de la música.

Los modelos locales son [Needle3](https://huggingface.co/Cactus-Compute/needle3) de Cactus Compute y [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) de hexgrad con [pesos ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX). El archivo tools/prepare.mjs documenta los componentes, versiones y sumas de comprobación.

- Los avisos y las licencias de [ONNX Runtime](https://github.com/microsoft/onnxruntime/tree/v1.22.0) se incluyen en los recursos de la aplicación junto con la licencia del modelo Needle3. Consulta [la preparación de los motores](tools/prepare.mjs).
- [AndroidX Media3](https://github.com/androidx/media), [WorkManager](https://developer.android.com/jetpack/androidx/releases/work), [Firebase Messaging](https://github.com/firebase/firebase-android-sdk), [Vosk](https://github.com/alphacep/vosk-api) y [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) conservan sus licencias. También se utilizan [JNA](https://github.com/java-native-access/jna), [jsoup](https://jsoup.org/license), [Kotlin](https://github.com/JetBrains/kotlin) y [NewPipe Extractor](https://github.com/TeamNewPipe/NewPipeExtractor/blob/v0.27.1/LICENSE).
- Las [dependencias de Android](app/build.gradle) y el [generador de locuciones](tools/voicebank.py) indican los componentes específicos. El generador utiliza eSpeak NG durante la compilación.

Los audios de la emisora se generan con Kokoro y los perfiles ef_dora y af_heart. El reconocimiento opcional utiliza [Vosk](https://alphacephei.com/vosk/) y sus [modelos de inglés y español](https://alphacephei.com/vosk/models). Las letras adicionales proceden de [Unison](https://github.com/better-lyrics/unison) y [lyrics.ovh](https://lyricsovh.docs.apiary.io/). Esta integración de Unison está destinada al proyecto abierto bajo GPLv3 con acceso gratuito a las letras. Los créditos enlazados aparecen al final de la letra.

Las obras musicales, letras, carátulas, nombres y marcas pertenecen a sus respectivos titulares. Esta licencia de software no otorga permisos de redistribución sobre el catálogo.


La base de estadísticas utiliza AndroidX Room. Nextbox Radio incorpora datos de Radio Browser, geografía de GeoNames y atribuciones adicionales consultables en la información del mapa. El estado de una emisora depende de su proveedor.
