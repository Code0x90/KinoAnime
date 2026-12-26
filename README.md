# AnimeAV1 para Kino

Plugin nativo de Kino que busca títulos e imágenes en TMDB, obtiene el ID de IMDb de cada serie y consulta un addon de metadatos configurado para TVDB para mostrar sus temporadas. Al reproducir consulta AnimeAV1 usando el ID de episodio compatible con IMDb (`tt…:temporada:episodio`), conserva encabezados y subtítulos, quita URLs repetidas y entrega una fuente principal más hasta ocho alternativas con sus etiquetas originales de calidad/idioma.

AnimeAV1 declara compatibilidad con IDs `tt` y `tmdb:`. El plugin separa la fuente del orden de episodios del ID de reproducción: el addon de metadatos aporta `season`/`episode`, y el plugin arma un ID IMDb que AnimeAV1 acepta.

## Configurar temporadas de anime

En Ajustes del plugin, pega la URL `manifest.json` de un addon de metadatos Stremio configurado para usar TVDB como proveedor de temporadas de anime. En Nuvio, esto corresponde a «Anime season & episode source: TVDB» y «Anime Stream Compatibility ID: IMDb». En Kino el ajuste guarda solo esa URL y el plugin consulta su recurso `meta`; la fuente de streams continúa siendo AnimeAV1.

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

Las pruebas incluidas usan respuestas simuladas y comprueban la búsqueda, el cruce TMDB→IMDb, cuatro temporadas con 85 episodios, la ruta Stremio de películas y series, deduplicación, encabezados, subtítulos y alternativas. La prueba real requiere configurar el addon de metadatos y probar desde Kino.
