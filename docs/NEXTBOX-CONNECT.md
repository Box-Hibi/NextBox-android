# Nextbox Connect v1 · Contrato para la aplicación de PC

Implementa un servidor WebSocket sobre TLS en la PC, vinculado al reproductor de escritorio. La PC mantiene su propia biblioteca, resuelve el audio y sigue reproduciendo cuando Android desconecta. El teléfono es el cliente. No se usan cuentas ni se sincronizan las bibliotecas.

## Vinculación

1. Escucha en una IPv4 de la red privada (10/8, 172.16/12 o 192.168/16), en un puerto entre 1024 y 65535, ruta `/nextbox/v1`. Limita el acceso a la LAN. No abras puertos en el router. Usa un certificado TLS vigente con la dirección IP como SAN de tipo IP. Puede ser autofirmado. Conserva su clave en el almacén del sistema. Android exige que el certificado presentado coincida con el QR y verifica la dirección.
2. Al pulsar Vincular en PC, genera un secreto aleatorio de 32 bytes, base64url sin relleno, de un solo uso y máximo 90 segundos. Muestra un QR de texto JSON como el siguiente. Sustituye los valores de ejemplo. Usa la huella SHA-256 del DER del certificado completo, 64 dígitos hexadecimales en minúsculas.

```json
{"format":"nextbox-connect-1","host":"192.168.1.20","port":9473,"sha256":"<huella>","token":"<secreto temporal>"}
```

3. El teléfono conecta a `wss://192.168.1.20:9473/nextbox/v1`. Intercambia objetos JSON UTF-8, uno por mensaje de texto. El primero es `{"type":"pair","token":"…"}`. Valida y consume el secreto, solicita confirmación local y contesta antes de 20 segundos con `{"type":"ready","name":"PC de Josua","token":"…"}`. Este segundo token ha de ser nuevo, de 32 bytes aleatorios con la misma codificación. Guarda solo su huella para autorizar sesiones futuras. No registres los tokens. Rechaza clientes web con Origin inesperado y conexiones sin autenticar.
4. Para reconectar, Android envía `{"type":"resume","token":"…"}`. Devuelve `{"type":"ready","name":"PC de Josua"}`. Si no está autorizado, cierra con 1008. Implementa revocación en PC y escucha `{"type":"unlink"}` para invalidar el token si la sesión está activa. Sin conexión, olvidar en el teléfono solo elimina la copia local. Si cambia la IP o el certificado, vuelve a mostrar un QR.
5. Admite ping/pong. Al regresar al primer plano Android reconecta y pide `{"type":"state"}`. Contesta con el estado completo y vuelve a enviarlo tras cada cambio y una vez por segundo durante la reproducción. Usa milisegundos, volumen del reproductor de 0 a 100, booleanos y hasta 100 elementos de cola. Portada opcional de un CDN musical compatible, nunca rutas de disco ni imágenes codificadas.

```json
{"type":"state","title":"Tema","artist":"Artista","cover":"","playing":true,"positionMs":18000,"durationMs":181000,"volume":42,"shuffle":false,"repeat":false,"queue":[{"title":"Siguiente","artist":"Grupo"}]}
```

## Controles y búsqueda

Los comandos del teléfono llevan una propiedad numérica `id` para correlación dentro de la conexión. Los mensajes de protocolo `state` y `unlink` pueden llegar sin id.

| type | Otros campos | Acción |
| --- | --- | --- |
| play, pause, next, previous | Ninguno | Operar el reproductor |
| seek | positionMs | Ajustar la posición |
| volume | value | Ajustar el volumen del reproductor |
| repeat, shuffle | enabled | Repetir cola o activar aleatorio |
| search | query | Buscar hasta 40 canciones en el catálogo de PC |
| playResult | key | Reproducir un resultado reciente de esta sesión |
| playList | data | Reemplazar la cola e iniciar, sin guardar |
| saveList | data | Importar una copia, sin sobrescribir una lista existente |
| enqueue | data | Añadir al final sin interrumpir |

Para `{"type":"search","id":7,"query":"rock"}` responde `{"type":"results","id":7,"items":[{"key":"r1","title":"Tema","artist":"Grupo"}]}`. Las claves son opacas, restringidas a la sesión. No aceptes rutas ni comandos del sistema. Para otras acciones confirma con `{"type":"ack","id":8}` al terminar, o `{"type":"error","id":8}`. El móvil espera 15 segundos por una transferencia. No repitas inserciones al recibir un id duplicado en la misma conexión.

## Listas

```json
{"type":"saveList","id":8,"data":{"format":"nyx-playlist-1","name":"Favoritas","tracks":[{"id":"https://www.youtube.com/watch?v=AAAAAAAAAAA","title":"Ejemplo","artist":"Grupo","kind":"song","duration":180,"source":"YouTube"}]}}
```

`data` también es el contenido JSON UTF-8 de un archivo .nextbox. Máximo 1.000 entradas y 500.000 bytes por lista. Valida antes de modificar la cola. Conserva orden y repeticiones. La duración de pista en este formato se expresa en segundos. Acepta solo canciones públicas de YouTube, SoundCloud o Bandcamp mediante sus resolutores de catálogo. Nunca abras URL arbitrarias ni sigas redirecciones a hosts privados. Rechaza archivos locales y datos incompatibles. Límite por trama Android → PC 520.000 bytes y PC → Android 128.000 caracteres. El protocolo no transfiere audio, perfiles ni contraseñas.

## Prueba conjunta

Vincula ambas apps en la misma red. Prueba un código caducado y la reconexión con el QR ya consumido. Busca una canción, reprodúcela, pausa, avanza y cambia volumen. Envía 99 pistas con duplicados, comprueba orden y verifica que solo Guardar crea una lista persistente. Desconecta el teléfono y verifica que la PC sigue sonando. Revoca el dispositivo y comprueba que no puede reconectar.
