# syntax=docker/dockerfile:1
# Monorepo MiauMiau — un Dockerfile, dos targets:
#   docker build --target api .
#   docker build --target crm --build-arg VITE_API_BASE_URL=... .
# En EasyPanel despliega el servicio Compose (docker-compose.yml), no un App suelto.
# La app de repartidores es mobile y solo consume el API; no se dockeriza aquí.

# =============================================================================
# API (miaumiau-backend)
# =============================================================================
FROM node:20 AS api

WORKDIR /app

COPY miaumiau-backend/package.json miaumiau-backend/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY miaumiau-backend/ ./

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["node", "src/app.js"]

# =============================================================================
# CRM / Control Center (miaumiua-front)
# =============================================================================
FROM node:20 AS crm-build

WORKDIR /app

COPY miaumiua-front/package.json ./
COPY miaumiua-front/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY miaumiua-front/ ./

# Vite hornea estas variables en el JS. En EasyPanel deben existir en Environment
# ANTES del deploy (Compose las pasa como build args).
ARG VITE_API_BASE_URL
ARG VITE_GOOGLE_MAPS_API_KEY
ARG VITE_IMAGE_BASE_URL
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_GOOGLE_MAPS_API_KEY=$VITE_GOOGLE_MAPS_API_KEY
ENV VITE_IMAGE_BASE_URL=$VITE_IMAGE_BASE_URL

RUN npm run build

FROM nginx:stable AS crm

COPY --from=crm-build /app/dist /usr/share/nginx/html
COPY miaumiua-front/dockerizer/nginx.conf /etc/nginx/conf.d/default.conf
COPY miaumiua-front/dockerizer/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh \
    && sed -i 's/\r$//' /entrypoint.sh

EXPOSE 80
CMD ["/entrypoint.sh"]
