# This build never calls a wildlife or weather API. Optional published public
# snapshots included in web/public/data/ are copied by the Vite static build.
FROM node:24-alpine AS build
WORKDIR /app
COPY web/package.json web/package-lock.json ./web/
RUN npm --prefix web ci
COPY pipeline/contracts.ts ./pipeline/contracts.ts
COPY web/ ./web/
RUN npm --prefix web run build

FROM nginx:stable-alpine
COPY --from=build /app/web/dist/ /usr/share/nginx/html/
EXPOSE 80
