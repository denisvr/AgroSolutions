# Contexto: a pasta do front-end (Frontend/agro-frontend).
FROM node:26 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# "production" usa Entra ID; "local" usa o login de desenvolvimento.
ARG CONFIGURATION=production
COPY . .
RUN npx ng build --configuration $CONFIGURATION

FROM nginx:alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/agro-frontend/browser /usr/share/nginx/html
EXPOSE 80
