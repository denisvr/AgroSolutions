using FIAP.AgroSolutions.Farm.Domain.Entities;
using FIAP.AgroSolutions.Farm.Infrastructure.Persistence;
using FIAP.AgroSolutions.Farm.Infrastructure.Repositories;
using FIAP.AgroSolutions.Farm.Tests.TestCommon.Db;
using FIAP.AgroSolutions.Messaging.Fields;
using FluentAssertions;
using System.Diagnostics;
using System.Text.Json;

namespace FIAP.AgroSolutions.Farm.Tests.Integration.Infrastructure;

public sealed class FieldEventsTests : IAsyncDisposable
{
    private static readonly Guid Owner = Guid.NewGuid();
    private readonly SqliteInMemoryDb _db = new();

    [Fact]
    public async Task Creating_a_field_saves_its_event()
    {
        var field = await CreateField(await CreateFarm());

        (await Events()).Should().Equal(new FieldChanged(field.Id, Owner, Deleted: false, "Soy"));
    }

    [Fact]
    public async Task Changing_the_crop_announces_the_field_again()
    {
        var field = await CreateField(await CreateFarm());

        await using var ctx = FarmDbContextFactory.Create(_db.Connection);
        field.Crop = "Coffee";
        await new FieldRepository(ctx).UpdateAsync(field, default);

        (await Events()).Should().HaveCount(2)
            .And.Contain(new FieldChanged(field.Id, Owner, Deleted: false, "Coffee"));
    }

    [Fact]
    public async Task Renaming_a_field_saves_no_event()
    {
        var field = await CreateField(await CreateFarm());

        await using var ctx = FarmDbContextFactory.Create(_db.Connection);
        field.Name = "New name";
        await new FieldRepository(ctx).UpdateAsync(field, default);

        (await Events()).Should().ContainSingle();
    }

    [Fact]
    public async Task Deleting_a_field_saves_its_event()
    {
        var field = await CreateField(await CreateFarm());

        await using var ctx = FarmDbContextFactory.Create(_db.Connection);
        await new FieldRepository(ctx).DeleteAsync(field, default);

        (await Events()).Should().Contain(new FieldChanged(field.Id, Owner, Deleted: true, "Soy"));
    }

    [Fact]
    public async Task Deleting_a_farm_saves_an_event_for_each_of_its_fields()
    {
        var farm = await CreateFarm();
        var first = await CreateField(farm);
        var second = await CreateField(farm);

        await using var ctx = FarmDbContextFactory.Create(_db.Connection);
        var repository = new FarmRepository(ctx);
        await repository.DeleteAsync((await repository.GetByIdAsync(farm.Id, Owner, default))!, default);

        (await Events()).Where(e => e.Deleted).Select(e => e.FieldId).Should().BeEquivalentTo([first.Id, second.Id]);
        ctx.Fields.Should().BeEmpty();
    }

    [Fact]
    public async Task The_event_keeps_the_trace_of_the_change()
    {
        var farm = await CreateFarm();
        using var request = new Activity("request").Start();

        await CreateField(farm);

        using var ctx = FarmDbContextFactory.Create(_db.Connection);
        ctx.OutboxMessages.Should().ContainSingle().Which.TraceParent.Should().Be(request.Id);
    }

    private async Task<Domain.Entities.Farm> CreateFarm()
    {
        await using var ctx = FarmDbContextFactory.Create(_db.Connection);
        var farm = new Domain.Entities.Farm { OwnerUserId = Owner, Name = "Farm" };
        await new FarmRepository(ctx).AddAsync(farm, default);
        return farm;
    }

    private async Task<Field> CreateField(Domain.Entities.Farm farm)
    {
        await using var ctx = FarmDbContextFactory.Create(_db.Connection);
        var field = new Field { FarmId = farm.Id, OwnerUserId = Owner, Name = "Field", Crop = "Soy" };
        await new FieldRepository(ctx).AddAsync(field, default);
        return field;
    }

    private Task<List<FieldChanged>> Events()
    {
        using var ctx = FarmDbContextFactory.Create(_db.Connection);
        return Task.FromResult(ctx.OutboxMessages.AsEnumerable()
            .Select(m => JsonSerializer.Deserialize<FieldChanged>(m.Payload, JsonSerializerOptions.Web)!)
            .ToList());
    }

    public ValueTask DisposeAsync() => _db.DisposeAsync();
}
