FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# copia só o csproj primeiro (pra cache do restore)
COPY Users/src/FIAP.AgroSolutions.Users.Api/FIAP.AgroSolutions.Users.Api.csproj Users/src/FIAP.AgroSolutions.Users.Api/
COPY Users/src/FIAP.AgroSolutions.Users.Application/*.csproj Users/src/FIAP.AgroSolutions.Users.Application/
COPY Users/src/FIAP.AgroSolutions.Users.Infrastructure/*.csproj Users/src/FIAP.AgroSolutions.Users.Infrastructure/
COPY Users/src/FIAP.AgroSolutions.Users.Domain/*.csproj Users/src/FIAP.AgroSolutions.Users.Domain/

RUN dotnet restore "Users/src/FIAP.AgroSolutions.Users.Api/FIAP.AgroSolutions.Users.Api.csproj"

# agora copia o resto
COPY . .
RUN dotnet publish "Users/src/FIAP.AgroSolutions.Users.Api/FIAP.AgroSolutions.Users.Api.csproj" -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080
ENTRYPOINT ["dotnet", "FIAP.AgroSolutions.Users.Api.dll"]
