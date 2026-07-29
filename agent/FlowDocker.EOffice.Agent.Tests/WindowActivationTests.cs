using System.Windows;
using FlowDocker.EOffice.Agent;

namespace FlowDocker.EOffice.Agent.Tests;

public class WindowActivationTests
{
    [Fact]
    public void HiddenWindowIsShownAndActivated()
    {
        var plan = WindowActivation.Plan(false, WindowState.Normal);
        Assert.True(plan.Show);
        Assert.False(plan.Restore);
        Assert.True(plan.Activate);
    }

    [Fact]
    public void MinimizedWindowIsRestoredBeforeActivation()
    {
        var plan = WindowActivation.Plan(true, WindowState.Minimized);
        Assert.False(plan.Show);
        Assert.True(plan.Restore);
        Assert.True(plan.Activate);
    }

    [Fact]
    public void VisibleWindowBehindBrowserIsActivatedWithoutAnotherShow()
    {
        var plan = WindowActivation.Plan(true, WindowState.Normal);
        Assert.False(plan.Show);
        Assert.False(plan.Restore);
        Assert.True(plan.Activate);
    }
}
