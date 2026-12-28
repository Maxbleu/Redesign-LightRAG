# Seguridad

Si encuentras un fallo de seguridad, no lo cuentes en una *issue* pública. Avisa en privado desde la pestaña **Security** del repositorio, con **Report a vulnerability**. Si ese botón no aparece, abre una *issue* que solo diga que has encontrado un fallo, sin explicarlo, y te diremos por dónde contarlo.

Di qué versión usas, cómo se repite y qué se puede llegar a hacer con él.

Los fallos del motor, que también están en el proyecto original, se avisan en [LightRAG](https://github.com/HKUDS/LightRAG/security).

## Antes de ponerlo en internet

- Pon `AUTH_ACCOUNTS` y `TOKEN_SECRET`. Sin cuentas entra cualquiera que tenga la dirección.
- Sirve la aplicación por HTTPS.
- Da a cada programa su propia clave de API, atada a su workspace y de solo lectura si no necesita escribir.
- No subas `.env` a ningún repositorio. Aquí ya está excluido.
