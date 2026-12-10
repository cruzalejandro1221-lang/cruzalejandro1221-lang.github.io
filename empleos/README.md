# Radar de empleos

App para celular (PWA) que junta puestos de **analista comercial / planeamiento** en Perú desde LinkedIn, Computrabajo, Bumeran e Indeed.

- **App:** `empleos/index.html` + `app.js` (sin dependencias). Se instala desde el navegador del celular.
- **Recolector:** `empleos/scraper/scrape.py`, corre en GitHub Actions (`.github/workflows/radar-empleos.yml`) cada 3 horas de 7 a. m. a 10 p. m. (hora de Lima) y con el botón Actualizar de la app.
- **Reglas** (qué entra, qué se excluye, puntaje, empresas objetivo): `empleos/scraper/rules.py`.
- **Datos:** `empleos/data/jobs.json` (lo lee la app), `empleos/data/cache.json` (descripciones completas, solo para el recolector).
- **Likes / dislikes:** `empleos/data/feedback.json` (se guarda desde la app si se conecta un token de GitHub). El recolector lo usa para reordenar; también sirve para que Claude vea el patrón.

Exclusiones pedidas: almacén, contabilidad, marketing (salvo trade marketing), jefaturas, practicantes y avisos que piden más de 5 años de experiencia.
