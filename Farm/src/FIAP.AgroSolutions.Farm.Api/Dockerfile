FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# copia só o csproj primeiro (pra cache do restore)
COPY Farm/src/FIAP.AgroSolutions.Farm.Api/FIAP.AgroSolutions.Farm.Api.csproj Farm/src/FIAP.AgroSolutions.Farm.Api/
COPY Farm/src/FIAP.AgroSolutions.Farm.Application/*.csproj Farm/src/FIAP.AgroSolutions.Farm.Application/
COPY Farm/src/FIAP.AgroSolutions.Farm.Infrastructure/*.csproj Farm/src/FIAP.AgroSolutions.Farm.Infrastructure/
COPY Farm/src/FIAP.AgroSolutions.Farm.Domain/*.csproj Farm/src/FIAP.AgroSolutions.Farm.Domain/

RUN dotnet restore "Farm/src/FIAP.AgroSolutions.Farm.Api/FIAP.AgroSolutions.Farm.Api.csproj"

# agora copia o resto
COPY . .
RUN dotnet publish "Farm/src/FIAP.AgroSolutions.Farm.Api/FIAP.AgroSolutions.Farm.Api.csproj" -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080
ENTRYPOINT ["dotnet", "FIAP.AgroSolutions.Farm.Api.dll"]
