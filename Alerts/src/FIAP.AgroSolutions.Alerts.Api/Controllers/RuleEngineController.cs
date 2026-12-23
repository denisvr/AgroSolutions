using FIAP.AgroSolutions.ServiceDefaults;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

[ApiController]
[Route("api/rule-engine")]
[Authorize]
public class RuleEngineController : ControllerBase
{
    private readonly RuleEngineQueryService _svc;

    public RuleEngineController(RuleEngineQueryService svc) => _svc = svc;

    [HttpGet("rules")]
    public async Task<IActionResult> GetRules(CancellationToken ct)
        => Ok(await _svc.GetRulesAsync(ct));

    [HttpGet("metadata")]
    public IActionResult GetMetadata()
        => Ok(_svc.GetMetadata());

    [HttpGet("state")]
    [OwnedField]
    public async Task<IActionResult> GetState([FromQuery, NotEmpty] Guid fieldId, CancellationToken ct)
        => Ok(await _svc.GetFieldStateAsync(fieldId, ct));
}