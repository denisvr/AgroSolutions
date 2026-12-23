FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Contexto: raiz do repositório (docker build -f Farm/src/FIAP.AgroSolutions.Farm.Api/Dockerfile .)
# Copia APENAS os csproj primeiro
COPY Shared/FIAP.AgroSolutions.Messaging/*.csproj Shared/FIAP.AgroSolutions.Messaging/
COPY Shared/FIAP.AgroSolutions.ServiceDefaults/*.csproj Shared/FIAP.AgroSolutions.ServiceDefaults/
COPY Farm/src/FIAP.AgroSolutions.Farm.Api/FIAP.AgroSolutions.Farm.Api.csproj Farm/src/FIAP.AgroSolutions.Farm.Api/
COPY Farm/src/FIAP.AgroSolutions.Farm.Application/*.csproj Farm/src/FIAP.AgroSolutions.Farm.Application/
COPY Farm/src/FIAP.AgroSolutions.Farm.Infrastructure/*.csproj Farm/src/FIAP.AgroSolutions.Farm.Infrastructure/
COPY Farm/src/FIAP.AgroSolutions.Farm.Domain/*.csproj Farm/src/FIAP.AgroSolutions.Farm.Domain/

RUN dotnet restore "Farm/src/FIAP.AgroSolutions.Farm.Api/FIAP.AgroSolutions.Farm.Api.csproj"

# Release por padrão; o compose.yaml usa Debug por causa do login de desenvolvimento.
ARG CONFIGURATION=Release

# Copia o resto
COPY Shared/ Shared/
COPY Farm/ Farm/
RUN dotnet publish "Farm/src/FIAP.AgroSolutions.Farm.Api/FIAP.AgroSolutions.Farm.Api.csproj" -c $CONFIGURATION -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080
ENTRYPOINT ["dotnet", "FIAP.AgroSolutions.Farm.Api.dll"]
