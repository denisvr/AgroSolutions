using FIAP.AgroSolutions.Alerts.Application.DTOs;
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
    public async Task<ActionResult<List<RuleEngineRuleResponse>>> GetRules(CancellationToken ct)
        => Ok(await _svc.GetRulesAsync(ct));

    [HttpGet("crop-limits")]
    public async Task<ActionResult<CropDroughtLimitsResponse>> GetCropLimits(CancellationToken ct)
        => Ok(await _svc.GetCropLimitsAsync(ct));

    [HttpGet("state")]
    [OwnedField]
    public async Task<ActionResult<List<RuleStateResponse>>> GetState([FromQuery, NotEmpty] Guid fieldId, CancellationToken ct)
        => Ok(await _svc.GetFieldStateAsync(fieldId, ct));
}