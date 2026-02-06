FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# copia só o csproj primeiro (pra cache do restore)
COPY SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Api/FIAP.AgroSolutions.SensorIngestion.Api.csproj SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Api/
COPY SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Application/*.csproj SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Application/
COPY SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Infrastructure/*.csproj SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Infrastructure/
COPY SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Domain/*.csproj SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Domain/

RUN dotnet restore "SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Api/FIAP.AgroSolutions.SensorIngestion.Api.csproj"

# agora copia o resto
COPY . .
RUN dotnet publish "SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Api/FIAP.AgroSolutions.SensorIngestion.Api.csproj" -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080
ENTRYPOINT ["dotnet", "FIAP.AgroSolutions.SensorIngestion.Api.dll"]
