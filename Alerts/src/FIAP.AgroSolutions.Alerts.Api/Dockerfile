FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# copia só o csproj primeiro (pra cache do restore)
COPY Alerts/src/FIAP.AgroSolutions.Alerts.Api/FIAP.AgroSolutions.Alerts.Api.csproj Alerts/src/FIAP.AgroSolutions.Alerts.Api/
COPY Alerts/src/FIAP.AgroSolutions.Alerts.Application/*.csproj Alerts/src/FIAP.AgroSolutions.Alerts.Application/
COPY Alerts/src/FIAP.AgroSolutions.Alerts.Infrastructure/*.csproj Alerts/src/FIAP.AgroSolutions.Alerts.Infrastructure/
COPY Alerts/src/FIAP.AgroSolutions.Alerts.Domain/*.csproj Alerts/src/FIAP.AgroSolutions.Alerts.Domain/

RUN dotnet restore "Alerts/src/FIAP.AgroSolutions.Alerts.Api/FIAP.AgroSolutions.Alerts.Api.csproj"

# agora copia o resto
COPY . .
RUN dotnet publish "Alerts/src/FIAP.AgroSolutions.Alerts.Api/FIAP.AgroSolutions.Alerts.Api.csproj" -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080
ENTRYPOINT ["dotnet", "FIAP.AgroSolutions.Alerts.Api.dll"]
