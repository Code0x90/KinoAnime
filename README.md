# AnimeAV1 para Kino

Plugin nativo de Kino que busca títulos en TMDB y usa primero el recurso `meta` de AnimeAV1 para conservar sus temporadas y sus IDs de episodio. Si el addon no devuelve episodios, usa los metadatos de Kino/TMDB como respaldo. Al reproducir consulta el endpoint `stream` de AnimeAV1, conserva el ID exacto del episodio, encabezados y subtítulos, quita URLs repetidas y entrega una fuente principal más hasta ocho alternativas con sus etiquetas originales de calidad/idioma.

El addon no publica catálogo ni búsqueda: este plugin usa TMDB para encontrar la obra. AnimeAV1 declara `meta` y `stream` para películas y series, por eso el listado de temporadas se toma de sus `meta.videos` y cada episodio conserva el `id` que el addon le asignó.

## Diagnóstico

Los mensajes `[kino-animeav1]` se escriben con `kino.log`/`console.info` y registran etapas, cantidades, código HTTP o de error y el ID TMDB. No imprimen URLs de reproducción, encabezados, credenciales ni la búsqueda. En Kino se ven en los registros del plugin; en las pruebas locales van a stderr.

## Pruebas locales

```sh
npm test
```

Con el kit oficial de Kino (carpeta `sdk/`):

```sh
node sdk/validate.mjs .
node sdk/run.mjs . search "KonoSuba"
node sdk/run.mjs . resolve '{"kind":"movie","tmdbId":123}'
```

Las pruebas incluidas usan respuestas simuladas y comprueban la búsqueda, cuatro temporadas con 85 episodios, la ruta Stremio de películas y series, deduplicación, encabezados, subtítulos y alternativas. La prueba real del servidor se debe hacer desde Kino o desde un entorno que resuelva el host del addon.
