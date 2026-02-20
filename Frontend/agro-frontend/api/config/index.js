module.exports = async function (context, req) {
  context.res = {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    },
    body: {
      usersApiBaseUrl: process.env.USERS_API_BASE_URL || ""
    }
  };
};
