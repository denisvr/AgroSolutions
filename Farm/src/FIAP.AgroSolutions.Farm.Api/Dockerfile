FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Copia APENAS os csproj primeiro
COPY src/FIAP.AgroSolutions.Farm.Api/FIAP.AgroSolutions.Farm.Api.csproj src/FIAP.AgroSolutions.Farm.Api/
COPY src/FIAP.AgroSolutions.Farm.Application/*.csproj src/FIAP.AgroSolutions.Farm.Application/
COPY src/FIAP.AgroSolutions.Farm.Infrastructure/*.csproj src/FIAP.AgroSolutions.Farm.Infrastructure/
COPY src/FIAP.AgroSolutions.Farm.Domain/*.csproj src/FIAP.AgroSolutions.Farm.Domain/

RUN dotnet restore "src/FIAP.AgroSolutions.Farm.Api/FIAP.AgroSolutions.Farm.Api.csproj"

# Copia o resto
COPY . .
RUN dotnet publish "src/FIAP.AgroSolutions.Farm.Api/FIAP.AgroSolutions.Farm.Api.csproj" -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080
ENTRYPOINT ["dotnet", "FIAP.AgroSolutions.Farm.Api.dll"]
