FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Copia APENAS os csproj primeiro
COPY src/FIAP.AgroSolutions.Alerts.Api/FIAP.AgroSolutions.Alerts.Api.csproj src/FIAP.AgroSolutions.Alerts.Api/
COPY src/FIAP.AgroSolutions.Alerts.Application/*.csproj src/FIAP.AgroSolutions.Alerts.Application/
COPY src/FIAP.AgroSolutions.Alerts.Infrastructure/*.csproj src/FIAP.AgroSolutions.Alerts.Infrastructure/
COPY src/FIAP.AgroSolutions.Alerts.Domain/*.csproj src/FIAP.AgroSolutions.Alerts.Domain/

RUN dotnet restore "src/FIAP.AgroSolutions.Alerts.Api/FIAP.AgroSolutions.Alerts.Api.csproj"

# Copia o resto
COPY . .
RUN dotnet publish "src/FIAP.AgroSolutions.Alerts.Api/FIAP.AgroSolutions.Alerts.Api.csproj" -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080
ENTRYPOINT ["dotnet", "FIAP.AgroSolutions.Alerts.Api.dll"]
