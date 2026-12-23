FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Contexto: raiz do repositório (docker build -f Alerts/src/FIAP.AgroSolutions.Alerts.Api/Dockerfile .)
# Copia APENAS os csproj primeiro
COPY Shared/FIAP.AgroSolutions.Messaging/*.csproj Shared/FIAP.AgroSolutions.Messaging/
COPY Shared/FIAP.AgroSolutions.ServiceDefaults/*.csproj Shared/FIAP.AgroSolutions.ServiceDefaults/
COPY Alerts/src/FIAP.AgroSolutions.Alerts.Api/FIAP.AgroSolutions.Alerts.Api.csproj Alerts/src/FIAP.AgroSolutions.Alerts.Api/
COPY Alerts/src/FIAP.AgroSolutions.Alerts.Application/*.csproj Alerts/src/FIAP.AgroSolutions.Alerts.Application/
COPY Alerts/src/FIAP.AgroSolutions.Alerts.Infrastructure/*.csproj Alerts/src/FIAP.AgroSolutions.Alerts.Infrastructure/
COPY Alerts/src/FIAP.AgroSolutions.Alerts.Domain/*.csproj Alerts/src/FIAP.AgroSolutions.Alerts.Domain/

RUN dotnet restore "Alerts/src/FIAP.AgroSolutions.Alerts.Api/FIAP.AgroSolutions.Alerts.Api.csproj"

# Release por padrão; o compose.yaml usa Debug por causa do login de desenvolvimento.
ARG CONFIGURATION=Release

# Copia o resto
COPY Shared/ Shared/
COPY Alerts/ Alerts/
RUN dotnet publish "Alerts/src/FIAP.AgroSolutions.Alerts.Api/FIAP.AgroSolutions.Alerts.Api.csproj" -c $CONFIGURATION -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080
ENTRYPOINT ["dotnet", "FIAP.AgroSolutions.Alerts.Api.dll"]
