FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Copia APENAS os csproj primeiro
COPY src/FIAP.AgroSolutions.SensorIngestion.Api/FIAP.AgroSolutions.SensorIngestion.Api.csproj src/FIAP.AgroSolutions.SensorIngestion.Api/
COPY src/FIAP.AgroSolutions.SensorIngestion.Application/*.csproj src/FIAP.AgroSolutions.SensorIngestion.Application/
COPY src/FIAP.AgroSolutions.SensorIngestion.Infrastructure/*.csproj src/FIAP.AgroSolutions.SensorIngestion.Infrastructure/
COPY src/FIAP.AgroSolutions.SensorIngestion.Domain/*.csproj src/FIAP.AgroSolutions.SensorIngestion.Domain/

RUN dotnet restore "src/FIAP.AgroSolutions.SensorIngestion.Api/FIAP.AgroSolutions.SensorIngestion.Api.csproj"

# Copia o resto
COPY . .
RUN dotnet publish "src/FIAP.AgroSolutions.SensorIngestion.Api/FIAP.AgroSolutions.SensorIngestion.Api.csproj" -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080
ENTRYPOINT ["dotnet", "FIAP.AgroSolutions.SensorIngestion.Api.dll"]
