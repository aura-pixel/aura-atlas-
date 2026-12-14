# Contenido educativo en el editor de Aura Atlas

Desde **Contenidos**, un PDF ya asignado ofrece **Editar lectura**. También se puede llegar desde el editor de hipertexto, al abrir una unidad y elegir **Editar contenido del tema**. El PDF original sigue disponible aunque se publique una lectura editable. Se puede volver a mostrar sólo el original retirando los bloques convertidos.

## Edición y lectura

- La conversión reutiliza la extracción PDF del backend. Cada página con texto se convierte en un bloque editable en su orden original. El docente puede corregir el texto, cambiar el título, reordenar bloques y agregar contenido manual. La lectura y el PDF conservan su relación al reasignar el material a otro tema.
- Para definir un término, selecciona el texto en el bloque y elige **Definir selección**. Puedes editar o quitar la definición y agregar una referencia. El lector resalta hasta cinco coincidencias por término y bloque y abre la tarjeta con el cursor, el teclado o un toque.
- El lector muestra un índice por tema y controles para avanzar o volver. Sólo activa el bloque o visor seleccionado. El enlace de una lectura conserva la ubicación en la URL. Los enlaces antiguos a materiales siguen funcionando.
- Las actividades de selección múltiple y relación de columnas se pueden intercalar entre lecturas. El navegador evalúa las respuestas, explica el resultado y permite volver a intentar. Las respuestas y calificaciones de los visitantes quedan fuera de la base de datos.
- Un caso admite texto, secciones desplegables, una imagen por URL HTTPS con texto alternativo, imágenes o videos del hipertexto, actividades y referencias. Desde el caso se abre cada medio cuando se necesita. Los recursos complementarios se agrupan en una sección por tema y admiten título, descripción, categoría, enlace y referencia.

Los bloques ordenados se guardan en una tabla adicional por tema. La migración conserva las filas existentes y los temas anteriores siguen disponibles por sus materiales. La API carga los bloques sólo al abrir el tema y valida la propiedad al editar. Se mantiene la regla de cobertura del 30 % y la aprobación institucional para publicar. Un tema con bloques guardados cuenta como tema con contenido. En un hipertexto publicado, guardar actualiza la vista pública como ocurre con los demás cambios del editor.

## Verificación local

- Compilación local de la API y compilación optimizada de la web con comprobación TypeScript.
- Pasaron 65 pruebas unitarias de la API y las regresiones del extractor de PDF, del lector y del visor en Chromium y WebKit.
- `apps/api/test/topic-learning-regression.cjs` usa PostgreSQL de prueba en `127.0.0.1:55439`, R2 simulado y una API en `127.0.0.1:3099`. Con `--browser` también prueba la edición y lectura mediante la web local en el puerto 3001, apuntada a esa API. Cubre accesos, conversiones, guardado, glosario con ratón, teclado y toque, navegación, actividades, casos, recursos y reasignación.
- Las reglas de ESLint se ejecutaron sobre los componentes nuevos y el lector con un adaptador temporal para `minimatch` y `brace-expansion`. Reportaron cero errores y dos avisos de Next.js sobre imágenes HTML.

## Límites

La conversión inicial admite PDF con texto embebido. Mantiene el texto que devuelve el extractor y su orden de páginas, sin resumir. Un escaneo sin texto queda disponible como documento original. Las tablas, imágenes, fórmulas y el orden de lectura de diseños complejos requieren revisión manual. El texto editable conserva saltos de línea y definiciones contextuales. Las imágenes o videos adicionales se incorporan como recursos o en casos.

Las actividades están pensadas para práctica. Sus respuestas correctas se incluyen en la definición pública para que el navegador pueda dar retroalimentación inmediata. Los bloques tipados admiten futuras sugerencias de conceptos, preguntas o contenido como borradores revisables por el docente.
