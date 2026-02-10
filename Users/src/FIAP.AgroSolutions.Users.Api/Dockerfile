FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Copia APENAS os csproj primeiro
COPY src/FIAP.AgroSolutions.Users.Api/FIAP.AgroSolutions.Users.Api.csproj src/FIAP.AgroSolutions.Users.Api/
COPY src/FIAP.AgroSolutions.Users.Application/*.csproj src/FIAP.AgroSolutions.Users.Application/
COPY src/FIAP.AgroSolutions.Users.Infrastructure/*.csproj src/FIAP.AgroSolutions.Users.Infrastructure/
COPY src/FIAP.AgroSolutions.Users.Domain/*.csproj src/FIAP.AgroSolutions.Users.Domain/

RUN dotnet restore "src/FIAP.AgroSolutions.Users.Api/FIAP.AgroSolutions.Users.Api.csproj"

# Copia o resto
COPY . .
RUN dotnet publish "src/FIAP.AgroSolutions.Users.Api/FIAP.AgroSolutions.Users.Api.csproj" -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080
ENTRYPOINT ["dotnet", "FIAP.AgroSolutions.Users.Api.dll"]
