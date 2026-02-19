module.exports = async function (context, req) {
  context.res = {
    headers: { "Content-Type": "application/json" },
    body: {
      usersApiBaseUrl: process.env.USERS_API_BASE_URL || ""
    }
  };
};
