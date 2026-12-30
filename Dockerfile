# Pure-Bun static docs build for hanzoai/docs, exported static and served by
# hanzoai/static (the house static server; no nginx anywhere in the stack).
#
# APP selects which workspace to export, so every static site here is built the
# same way:
#
#     docker build --build-arg PUBLISHABLE_KEY=pk-... .
#     docker build --build-arg APP=zen-docs --build-arg PUBLISHABLE_KEY=pk-... .

FROM oven/bun:1.3.9-alpine AS build
RUN apk add --no-cache git libstdc++ libgcc
WORKDIR /src
COPY . .

ENV HANZO_DOCS_SYNC=0
ARG APP=docs
ARG PUBLISHABLE_KEY=
ENV NEXT_PUBLIC_PUBLISHABLE_KEY=$PUBLISHABLE_KEY

RUN case "$PUBLISHABLE_KEY" in \
      pk-*) : ;; \
      '')   echo "PUBLISHABLE_KEY is empty - pass --build-arg PUBLISHABLE_KEY=<pk-...> (KMS deploy/PUBLISHABLE_KEY, env prod)" >&2; exit 1 ;; \
      *)    echo "PUBLISHABLE_KEY is not a publishable key (expected a pk- prefix)" >&2; exit 1 ;; \
    esac

RUN bun install --frozen-lockfile \
 && bun run --cwd "apps/${APP}" build \
 && rm -rf node_modules apps/*/node_modules packages/*/node_modules \
           "apps/${APP}/.build-ssr" "apps/${APP}/.docs" \
           /root/.bun/install/cache

RUN sh scripts/check-export.sh "apps/${APP}/out"

FROM ghcr.io/hanzoai/static:0.5.15
ARG APP=docs
COPY --from=build /src/apps/${APP}/out /public
EXPOSE 3000
ENTRYPOINT ["/static", "-port", "3000", "-root", "/public"]
