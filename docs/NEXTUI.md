# Diseñar para NextUI 2

Desde Nextbox Android 2.2.0 (código 54), un paquete JSON describe pantallas, contenido y controles. Se descarga desde Nextbox Store con la cuenta vinculada. El teléfono guarda el diseño y una versión anterior. Las canciones y portadas remotas conservan sus requisitos de conexión habituales.

## Primer diseño

Copia [Litoral](../store/litoral.json) o [Prisma](../store/prisma-glass.json) y elige un identificador nuevo. Este ejemplo mínimo funciona en 2.2.0.

```json
{
  "id": "costa",
  "name": "Costa",
  "version": 1,
  "minCode": 54,
  "minEngine": 2,
  "format": "nextui-2",
  "accent": "#8EDFCC",
  "engine": {
    "version": 2,
    "material": "soft",
    "background": "#101719",
    "surface": "#182F30",
    "cover": "turntable",
    "home": [
      {"type":"collection","source":"featured","view":"hero","title":"Para ti"},
      {"type":"buttons","items":["explore","likes","openWorld","history"]},
      {"type":"collection","source":"recent","view":"rail","shape":"circle","title":"Recientes"},
      "discover", "picks", "shelves", "more", "genresGrid"
    ]
  }
}
```

Para ofrecer un tema básico a instalaciones antiguas, conserva el formato `nextui-1` de los ejemplos completos con los campos heredados y añade el objeto `engine`. Solo las versiones que entienden NextUI 2 interpretan el diseño completo. En ambos formatos, `navigation` ordena home, search, library y user una vez cada una. Los campos `density` e `icons` aceptan roomy/normal/tight y classic/fine/bold, respectivamente.

## Construcción de pantallas

En `engine.home`, el orden de los componentes determina la pantalla de inicio. El arreglo opcional `wide` reemplaza la composición desde 700 píxeles de ancho. Cada uno admite hasta 48 nodos, cuatro niveles de anidación y 96 elementos de colecciones personalizadas. Conserva al menos un bloque de contenido. Prueba también con una biblioteca vacía.

| Componente | Opciones |
|---|---|
| Bloques integrados en el nivel superior | board, old, discover, picks, shelves, clips, more, genresGrid. No repetir. |
| stack, grid, panel | children, title y columns de 1 a 4 |
| text | title y size con small, heading o display |
| buttons | items con explore, openWorld, pcOpen, inbox, looks, dj, library, search, likes, offline, history, eq, storeOpen o playback |
| collection | source con featured, recent, likes, local, discovery, quick, albums, videos o history. view con rail, tiles, list, hero o glass. shape con square, circle, portrait o wide. limit de 1 a 24, title, caption y columns. |
| Visibilidad de objetos | when admite online, offline, playing, history, likes o always al dibujar la pantalla |

Los colores usan seis dígitos hexadecimales. Define background, end, surface, ink y secondary. Ajusta angle (0–360), radius (0–40), blur (0–24), gap (4–28) y speed (60–150 por ciento de la duración). El modo ligero y el contraste alto tienen prioridad. El motor conserva el reproductor de vídeo y los permisos de Android.

| Área | Opciones de engine |
|---|---|
| Estilo | material glass/soft/solid/line, glass booleano para la lente, font system/serif/mono/hand, alignment start/center/end, motion fade/rise/slide/zoom/none |
| Navegación | labels para los nombres cortos de cada pestaña, nav icons/pill/labels, mini compact/disc/bar |
| Biblioteca | library list/tiles/shelves y libraryOrder con quick, lists y tracks en cualquier orden |
| Búsqueda y perfil | search grid/chips/tiles, profile classic/cards/compact |
| Reproductor | cover classic/ripple/turntable/round/immersive/poster/green/dial, lyrics system/hand/serif/mono |
| Controles lineales | playerLayout standard/center/reverse, playerOrder permuta title, seek y controls. transport permuta shuffle, prev, toggle, next y repeat. El dial tiene posiciones propias. |
| Aspecto del reproductor | progress solid/thin/bars/wave/light/steps, shape plain/circle/pill/glass/squircle/halo, skip single/double/ring y backdrop art/black/tint |

## Validar y publicar en Cloudflare R2

1. Usa un ID de hasta 40 caracteres con letras minúsculas, números, guion o guion bajo. Conserva ese ID al actualizar y aumenta el entero version. Revisa el JSON con `node tests/nextui.cjs ruta/diseño.json`. Para comprobar interacciones ejecuta `node tests/dynamic.cjs` con Playwright y CHROME_BIN.
2. Guarda el JSON en el bucket nextbox-store como `packages/{id}/{version}.nextui`, con tipo application/json. No sobrescribas versiones ya publicadas. Compara el contenido descargado con el original antes de anunciarlo.
3. En catalog.json conserva las demás entradas de items y reemplaza solo la del mismo ID. Copia id, name, version, accent, description, minCode y minEngine. La vista previa admite preview.background y preview.surface. El servidor comprueba la vinculación con Discord y entrega el paquete correspondiente.
4. En Perfil → Nextbox Store actualiza el catálogo y abre la ficha. Si el diseño ya está activo, Actualizar lo vuelve a dibujar. Para deshacer, pulsa Volver a la versión anterior. Si una publicación da problemas, publica el diseño corregido con un número superior.

No se interpreta HTML, JavaScript ni CSS enviado por los paquetes. Los objetos engine tienen un máximo de 24 000 caracteres serializados. El validador y los rangos están en [engine.js](../app/src/main/assets/engine.js). Una función nativa nueva o un componente que aún no existe requiere ampliar el motor y distribuir otra APK.
