# Aarja Scorecard Dashboard

Dashboard interno (Next.js) que visualiza las métricas del scorecard de Aarja
Health directamente desde BigQuery (`aarja-health-shops.scorecard.feed` y
`scorecard.cohorts`): ingresos por país, ingreso por suscripción, flujo de
suscriptores y retención de cohortes.

Protegido con una contraseña compartida (no es multiusuario, es un candado
simple para uso interno).

## Desarrollo local

```bash
npm install
cp .env.example .env.local   # y rellena los valores
npm run dev
```

### Modo demo (sin BigQuery)

Para ver el dashboard con datos de ejemplo sin configurar credenciales de
BigQuery, añade a `.env.local`:

```
SCORECARD_MOCK=1
DASHBOARD_PASSWORD=lo-que-quieras
```

## Variables de entorno

| Variable | Qué es |
|---|---|
| `DASHBOARD_PASSWORD` | Contraseña compartida para entrar al dashboard |
| `GCP_SERVICE_ACCOUNT_B64` | Clave de una service account de GCP (JSON), codificada en base64, con permiso de lectura (`roles/bigquery.dataViewer` + `roles/bigquery.jobUser`) sobre el proyecto `aarja-health-shops` |
| `SCORECARD_MOCK` | Opcional. Si es `1`, usa los datos de ejemplo en `fixtures/` en vez de BigQuery |

### Cómo generar `GCP_SERVICE_ACCOUNT_B64`

1. En Google Cloud Console (proyecto `aarja-health-shops`, cuenta de
   minoritonutrition): crea una service account nueva o reutiliza una,
   con los roles `BigQuery Data Viewer` y `BigQuery Job User`.
2. Genera una clave JSON para esa service account y descárgala.
3. Codifícala en base64 en una sola línea:
   ```bash
   base64 -w0 ruta/a/la-clave.json
   ```
   (en Mac, usa `base64 -i ruta/a/la-clave.json | tr -d '\n'`)
4. Pega ese valor como `GCP_SERVICE_ACCOUNT_B64` en las variables de entorno
   de Railway.

## Desplegar en Railway

1. Conecta este repo de GitHub a un nuevo proyecto en Railway.
2. En las variables de entorno del servicio, añade `DASHBOARD_PASSWORD` y
   `GCP_SERVICE_ACCOUNT_B64` (ver arriba).
3. Railway detecta Next.js automáticamente (Nixpacks) y usa `npm run build` +
   `npm run start`. El puerto lo gestiona Railway vía `$PORT` (Next.js ya lo
   respeta).
4. Una vez desplegado, Railway te da una URL pública — compártela solo con
   quien deba tener la contraseña.

## Arquitectura

- `app/api/feed`, `app/api/cohorts` — endpoints que consultan BigQuery
  (con caché en memoria de 10 min, ya que BigQuery cobra por bytes escaneados)
- `middleware.ts` — protege todo el sitio con la contraseña compartida
- `components/DashboardClient.tsx` — toda la visualización (Recharts),
  siguiendo la paleta y las reglas de accesibilidad de la skill `dataviz`
