(function() {
    function qp(name) {
        try {
            return new URLSearchParams(location.search).get(name) || '';
        } catch (_e) { return ''; }
    }

    function run() {
        if (!window.kin || !kin.classes || !kin.classes.Window) {
            console.error('drawio: kin app API unavailable');
            return;
        }
        var pkg = qp('kin_repo_package') || 'drawio';
        var query = {};
        var openPath = qp('kin_open_path');
        if (openPath) query.kin_open_path = openPath;
        new kin.classes.Window({
            entry: 'app.js',
            packageId: pkg,
            title: 'draw.io',
            width: 1280,
            height: 800,
            quitOnClose: true,
            module: true,
            query: query
        });
    }
    run();
})();
