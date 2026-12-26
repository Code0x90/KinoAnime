# AnimeAV1 para Kino

Plugin nativo de Kino que usa TMDB para buscar anime y mostrar portadas y metadatos. Para series, consulta el `tvdb_id` relacionado desde TMDB y obtiene de TVDB la lista de temporadas y capítulos. Para reproducir, construye el ID de episodio con el IMDb ID (`tt…:temporada:episodio`) que acepta AnimeAV1. Así el proveedor que ordena episodios queda separado del ID que busca las fuentes.

## Configuración

En Ajustes del plugin, añade una clave API de TheTVDB. El PIN de suscriptor es opcional y solo se usa si TVDB lo pide para esa clave. No se requiere una URL de otro addon. El plugin solicita un token TVDB al cargar los capítulos y no escribe la clave ni el token en los logs.

TMDB sigue aportando búsqueda, identificadores relacionados, portadas, fondo y descripción. TVDB aporta la numeración de temporadas y episodios. AnimeAV1 aporta las fuentes de reproducción.

## Diagnóstico

Los mensajes `[kino-animeav1]` registran etapas, cantidades y códigos HTTP o de error. No incluyen claves, tokens, encabezados ni URLs de reproducción.

## Pruebas locales

```sh
npm test
```

Las pruebas simulan las respuestas de TMDB, TVDB y AnimeAV1. Comprueban la asociación TMDB→TVDB/IMDb, cuatro temporadas con 85 episodios, solicitudes de autenticación TVDB y la normalización de fuentes, encabezados y subtítulos. Para probar TVDB en Kino, configura la clave API en los ajustes del plugin.
