# Stage 1: Build
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY NovaCRM.Domain/NovaCRM.Domain.csproj NovaCRM.Domain/
COPY NovaCRM.Application/NovaCRM.Application.csproj NovaCRM.Application/
COPY NovaCRM.Infrastructure/NovaCRM.Infrastructure.csproj NovaCRM.Infrastructure/
COPY NovaCRM.API/NovaCRM.API.csproj NovaCRM.API/
RUN dotnet restore NovaCRM.API/NovaCRM.API.csproj

COPY NovaCRM.Domain/ NovaCRM.Domain/
COPY NovaCRM.Application/ NovaCRM.Application/
COPY NovaCRM.Infrastructure/ NovaCRM.Infrastructure/
COPY NovaCRM.API/ NovaCRM.API/
RUN dotnet publish NovaCRM.API/NovaCRM.API.csproj -c Release -o /app/publish /p:UseAppHost=false

# Stage 2: Runtime (non-root + HEALTHCHECK)
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /app/uploads \
    && chown -R $APP_UID:$APP_UID /app

ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080

COPY --from=build --chown=$APP_UID:$APP_UID /app/publish .
USER $APP_UID

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8080/health || exit 1

ENTRYPOINT ["dotnet", "NovaCRM.API.dll"]
