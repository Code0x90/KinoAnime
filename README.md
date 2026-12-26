# AnimeAV1 para Kino

Plugin nativo de Kino que busca títulos en TMDB y consulta el endpoint `stream` del addon AnimeAV1 de Stremio. Normaliza cada fuente, conserva encabezados y subtítulos, quita URLs repetidas y entrega una fuente principal más hasta ocho alternativas con sus etiquetas originales de calidad/idioma.

El addon no publica catálogo ni búsqueda: este plugin usa TMDB para encontrar la obra y obtiene los episodios de series con `kino.meta`. Al resolver, forma IDs `tmdb:<id>` para películas y `tmdb:<id>:<temporada>:<episodio>` para series, que el manifiesto de AnimeAV1 declara compatibles.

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

Las pruebas incluidas usan respuestas simuladas y comprueban la búsqueda, episodios, ruta Stremio de películas y series, deduplicación, encabezados, subtítulos y alternativas. La prueba real del servidor se debe hacer desde Kino o desde un entorno que resuelva el host del addon.
