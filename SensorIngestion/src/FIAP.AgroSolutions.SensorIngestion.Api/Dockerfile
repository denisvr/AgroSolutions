FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Contexto: raiz do repositório (docker build -f SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Api/Dockerfile .)
# Copia APENAS os csproj primeiro
COPY Shared/FIAP.AgroSolutions.Messaging/*.csproj Shared/FIAP.AgroSolutions.Messaging/
COPY Shared/FIAP.AgroSolutions.ServiceDefaults/*.csproj Shared/FIAP.AgroSolutions.ServiceDefaults/
COPY SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Api/FIAP.AgroSolutions.SensorIngestion.Api.csproj SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Api/
COPY SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Application/*.csproj SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Application/
COPY SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Infrastructure/*.csproj SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Infrastructure/
COPY SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Domain/*.csproj SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Domain/

RUN dotnet restore "SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Api/FIAP.AgroSolutions.SensorIngestion.Api.csproj"

# Release por padrão; o compose.yaml usa Debug por causa do login de desenvolvimento.
ARG CONFIGURATION=Release

# Copia o resto
COPY Shared/ Shared/
COPY SensorIngestion/ SensorIngestion/
RUN dotnet publish "SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Api/FIAP.AgroSolutions.SensorIngestion.Api.csproj" -c $CONFIGURATION -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080
ENTRYPOINT ["dotnet", "FIAP.AgroSolutions.SensorIngestion.Api.dll"]
