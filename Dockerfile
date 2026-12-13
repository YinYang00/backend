# Imaginea backend-ului pentru instalarea la beneficiar (YT-122). La pornire
# aplica migrarile si datele de demo care lipsesc, apoi porneste serverul
# (docker/porneste.sh). Se foloseste din docker-compose.aplicatie.yml.
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# Fara hook-urile git (husky, dependenta de dezvoltare, nu se instaleaza).
RUN npm pkg delete scripts.prepare && npm ci --omit=dev
COPY src ./src
COPY scripts ./scripts
COPY docker/porneste.sh ./docker/porneste.sh
# Pe Windows, git poate scrie scriptul cu CRLF, pe care sh nu il ruleaza.
RUN sed -i 's/\r$//' docker/porneste.sh
EXPOSE 3000
CMD ["sh", "docker/porneste.sh"]
