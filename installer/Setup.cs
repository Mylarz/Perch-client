using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using Forms = System.Windows.Forms;

[assembly: AssemblyTitle("Perch Setup")]
[assembly: AssemblyProduct("Perch Client")]
[assembly: AssemblyCompany("Perch")]
[assembly: AssemblyFileVersion(Package.Version)]
[assembly: AssemblyInformationalVersion(Package.Version + "-rc.1")]

internal static class Setup
{
    static Window window;
    static bool busy, installed;
    static string destination;
    static string DefaultFolder {
        get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Perch Client"); }
    }

    static T Find<T>(string name) where T : class
    {
        return (T)window.FindName(name);
    }

    static Stream Resource(string name)
    {
        return Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
    }

    static void CheckHash(Stream stream, string expected, string item)
    {
        using (var sha = SHA256.Create()) {
            string actual = BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "");
            if (!actual.Equals(expected, StringComparison.OrdinalIgnoreCase))
                throw new IOException(item + " verification failed. Download a fresh copy of Perch Setup.");
        }
    }

    static string Validate(string input)
    {
        string path = input.Trim();
        if (path.Length < 4 || path.Length > 195 || path[1] != ':' || path[2] != '\\' ||
            path.IndexOf(':', 2) != -1 || path.IndexOfAny(Path.GetInvalidPathChars()) >= 0 ||
            path.IndexOfAny(new char[]{'*','?','/'}) >= 0 ||
            path.Substring(3).Split('\\').Any(s => String.IsNullOrWhiteSpace(s) || s.EndsWith(".") || s.EndsWith(" ")))
            throw new IOException("Choose a local folder below a drive root, up to 195 characters long.");
        path = Path.GetFullPath(path);
        if (File.Exists(path)) throw new IOException("Choose a folder instead of a file.");
        if (Directory.Exists(path) && Directory.EnumerateFileSystemEntries(path).Any() &&
            !(File.Exists(Path.Combine(path,"perch-client.exe")) && File.Exists(Path.Combine(path,"uninstall.exe"))))
            throw new IOException("This folder has other files. Select an empty folder or your existing Perch installation.");
        var drive = new DriveInfo(Path.GetPathRoot(path));
        if (drive.DriveType != DriveType.Fixed || drive.AvailableFreeSpace < 180L * 1024 * 1024)
            throw new IOException("Choose a local fixed drive with at least 180 MB free.");
        return path;
    }

    static void Install(string path, Action<int, string> report)
    {
        string temp = Path.Combine(Path.GetTempPath(), "Perch-" + Guid.NewGuid().ToString("N"));
        string setup = Path.Combine(temp, "Perch-package.exe");
        Directory.CreateDirectory(temp);
        try {
            report(0, "Checking the installation package");
            using (var input = Resource("Package"))
            using (var output = new FileStream(setup, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None)) {
                input.CopyTo(output);
                output.Position = 0;
                CheckHash(output, Package.Digest, "Package");
            }
            report(1, "Installing the launcher and Fabric modules");
            // NSIS requires the unquoted /D path to be the last argument. No command shell.
            var start = new ProcessStartInfo(setup, "/S /D=" + path) { UseShellExecute = false, WorkingDirectory = temp };
            using (var process = Process.Start(start)) {
                process.WaitForExit();
                if (process.ExitCode != 0)
                    throw new IOException("Windows setup returned code " + process.ExitCode + ". Close Perch and retry.");
            }
            report(2, "Verifying installed files");
            foreach (string entry in Package.Files) {
                string[] parts = entry.Split('|');
                using (var file = File.OpenRead(Path.Combine(path, parts[0]))) CheckHash(file, parts[1], parts[0]);
            }
            if (!File.Exists(Path.Combine(path, "uninstall.exe"))) throw new IOException("The uninstaller is missing.");
        } finally {
            try { File.Delete(setup); Directory.Delete(temp); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }

    static bool preview;
    static bool Motion { get { return !preview && SystemParameters.ClientAreaAnimation; } }

    static DoubleAnimationUsingKeyFrames Ease(double from, double to, int ms, int delay = 0)
    {
        var animation = new DoubleAnimationUsingKeyFrames { FillBehavior = FillBehavior.Stop };
        animation.KeyFrames.Add(new DiscreteDoubleKeyFrame(from, KeyTime.FromTimeSpan(TimeSpan.Zero)));
        if (delay > 0)
            animation.KeyFrames.Add(new DiscreteDoubleKeyFrame(from, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(delay))));
        animation.KeyFrames.Add(new EasingDoubleKeyFrame(to, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(delay + ms)),
            new CubicEase { EasingMode = EasingMode.EaseOut }));
        return animation;
    }

    static void Reveal(string name, int delay)
    {
        if (!Motion) return;
        var element = Find<FrameworkElement>(name);
        var offset = new TranslateTransform();
        element.RenderTransform = offset;
        offset.BeginAnimation(TranslateTransform.YProperty, Ease(9, 0, 285, delay));
        element.BeginAnimation(UIElement.OpacityProperty, Ease(.18, 1, 200, delay));
    }

    static void Bloom(string name, double start)
    {
        if (!Motion) return;
        var scale = new ScaleTransform();
        Find<FrameworkElement>(name).RenderTransform = scale;
        scale.BeginAnimation(ScaleTransform.ScaleXProperty, Ease(start, 1, 380));
        scale.BeginAnimation(ScaleTransform.ScaleYProperty, Ease(start, 1, 380));
    }

    static void Turn(double degrees)
    {
        if (!Motion) return;
        var rotation = new RotateTransform();
        Find<Canvas>("Orbits").RenderTransform = rotation;
        rotation.BeginAnimation(RotateTransform.AngleProperty, Ease(degrees, 0, 820));
    }

    static void Lift(Button button, double y)
    {
        if (!Motion) return;
        var transform = (TranslateTransform)button.RenderTransform;
        double previous = transform.Y;
        transform.Y = y;
        transform.BeginAnimation(TranslateTransform.YProperty, Ease(previous, y, 135));
    }

    static void Stage(int index, string text)
    {
        string[] names = { "CheckStep", "InstallStep", "VerifyStep" };
        Find<TextBlock>("Stage").Text = text;
        for (int i = 0; i < names.Length; i++) {
            var step = Find<Border>(names[i]);
            step.BeginAnimation(UIElement.OpacityProperty, null);
            step.Opacity = i <= index ? 1 : .18;
            if (i == index && Motion) {
                var pulse = new DoubleAnimation(1, .48, TimeSpan.FromMilliseconds(780)) {
                    AutoReverse = true, RepeatBehavior = RepeatBehavior.Forever
                };
                step.BeginAnimation(UIElement.OpacityProperty, pulse);
            }
        }
        Reveal("Stage", 0);
        Turn(-12);
    }

    static void Display(bool working, bool done)
    {
        busy = working;
        installed = done;
        Find<Button>("CloseButton").IsEnabled = !busy;
        Find<Button>("Cancel").IsEnabled = !busy;
        Find<Button>("Cancel").Content = done ? "_Finish" : "_Cancel";
        Find<Button>("Primary").IsEnabled = !busy;
        Find<Button>("Primary").Content = done ? "_Open Perch" : busy ? "Installing…" : "_Install Perch";
        Find<StackPanel>("Options").Visibility = busy || done ? Visibility.Collapsed : Visibility.Visible;
        Find<StackPanel>("Activity").Visibility = busy ? Visibility.Visible : Visibility.Collapsed;
        Find<TextBlock>("Kicker").Text = done ? "SETUP COMPLETE" : busy ? "IN PROGRESS" : "WINDOWS SETUP";
        Find<TextBlock>("Heading").Text = done ? "Perch is ready" : busy ? "Installing Perch" : "Install Perch Client";
        Find<TextBlock>("Description").Text = done ? "The launcher and bundled Fabric modules are installed. Open Perch to choose a profile and play." :
            busy ? "Keep this window open while setup finishes." : "Set up the launcher and bundled Fabric modules for your Windows account.";
        Find<StackPanel>("Success").Visibility = done ? Visibility.Visible : Visibility.Collapsed;
        if (!busy) Stage(-1, "");
        Reveal("Kicker", 0);
        Reveal("Heading", 30);
        Reveal("Description", 60);
        Reveal(done ? "Success" : busy ? "Activity" : "Options", 90);
        Reveal("Actions", 115);
        if (done) {
            Bloom("Seal", .55);
            Bloom("Emblem", .88);
            Turn(20);
        }
    }

    static async void Proceed(object sender, RoutedEventArgs args)
    {
        if (busy) return;
        try {
            if (installed) {
                Process.Start(new ProcessStartInfo(Path.Combine(destination, "perch-client.exe")) {
                    WorkingDirectory = destination, UseShellExecute = false });
                window.Close();
                return;
            }
            destination = Validate(Find<TextBox>("Folder").Text);
            Display(true, false);
            await Task.Run(() => Install(destination, (step, text) => window.Dispatcher.Invoke(new Action(() => Stage(step, text)))));
            Display(false, true);
            Find<Button>("Primary").Focus();
        } catch (Exception ex) {
            if (busy) Display(false, false);
            MessageBox.Show(window, ex.Message, installed ? "Could not open Perch" : "Setup needs attention", MessageBoxButton.OK, MessageBoxImage.Warning);
        }
    }

    static void Browse(object sender, RoutedEventArgs args)
    {
        using (var picker = new Forms.FolderBrowserDialog()) {
            picker.Description = "Choose a parent folder for Perch Client";
            picker.SelectedPath = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (picker.ShowDialog() != Forms.DialogResult.OK) return;
            string path = picker.SelectedPath;
            if (!Path.GetFileName(path).Equals("Perch Client", StringComparison.OrdinalIgnoreCase) && !File.Exists(Path.Combine(path, "perch-client.exe")))
                path = Path.Combine(path, "Perch Client");
            Find<TextBox>("Folder").Text = path;
        }
    }

    static void BuildWindow()
    {
        using (var xaml = Resource("Window.xaml")) window = (Window)XamlReader.Load(xaml);
        Find<TextBlock>("Version").Text = "Version " + Package.Version + "   /   Windows x64";
        Find<TextBox>("Folder").Text = DefaultFolder;
        Find<Button>("Primary").Click += Proceed;
        Find<Button>("Browse").Click += Browse;
        Find<Button>("Cancel").Click += delegate { window.Close(); };
        Find<Button>("CloseButton").Click += delegate { window.Close(); };
        Find<Border>("Grip").MouseLeftButtonDown += delegate { if (Mouse.LeftButton == MouseButtonState.Pressed) window.DragMove(); };
        foreach (string name in new[] { "Primary", "Browse", "Cancel", "CloseButton" }) {
            var button = Find<Button>(name);
            button.RenderTransform = new TranslateTransform();
            button.MouseEnter += (s,e) => Lift(button, -2);
            button.MouseLeave += (s,e) => Lift(button, 0);
            button.PreviewMouseLeftButtonDown += (s,e) => Lift(button, 1);
            button.PreviewMouseLeftButtonUp += (s,e) => Lift(button, button.IsMouseOver ? -2 : 0);
        }
        window.Loaded += delegate {
            Display(false, false);
            Bloom("Emblem", .76);
            Turn(-28);
            Reveal("Version", 100);
        };
        window.Closing += (s,e) => e.Cancel = busy;
        window.PreviewKeyDown += (s,e) => { if (!busy && e.Key == Key.Escape) window.Close(); };
        window.MaxWidth = SystemParameters.WorkArea.Width;
        window.MaxHeight = SystemParameters.WorkArea.Height;
        if (window.MaxHeight < 466 || window.MaxWidth < 760) {
            var content = (UIElement)window.Content;
            window.Content = null;
            window.Content = new Viewbox { Child = content, Stretch = Stretch.Uniform };
            ((FrameworkElement)content).Width = 760;
            ((FrameworkElement)content).Height = 466;
        }
    }

    static void CheckUi(string target)
    {
        preview = true;
        BuildWindow();
        window.Show();
        var root = (FrameworkElement)window.Content;
        root.UpdateLayout();
        var frame = new RenderTargetBitmap(760,466,96,96,PixelFormats.Pbgra32);
        frame.Render(root);
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(frame));
        using (var file = new FileStream(target,FileMode.CreateNew)) encoder.Save(file);
        preview = false;
        Display(true,false);
        Stage(0, "Checking");
        Stage(1, "Installing");
        Stage(2, "Verifying");
        if (Find<TextBlock>("Stage").Text != "Verifying") throw new Exception("Stage state failed");
        if (!busy || Find<Button>("Primary").IsEnabled) throw new Exception("Install state failed");
        Display(false,true);
        if (Find<StackPanel>("Success").Visibility != Visibility.Visible) throw new Exception("Completion state failed");
        if (!installed || !Find<Button>("Primary").IsEnabled) throw new Exception("Finish state failed");
        window.Close();
    }

    [STAThread]
    public static int Main(string[] args)
    {
        try {
            if (args.Length == 2 && args[0] == "--check-ui") { CheckUi(args[1]); return 0; }
            if (args.Length > 0) {
                if (!args[0].Equals("/S",StringComparison.OrdinalIgnoreCase)) return 2;
                string dir = String.Join(" ",args.Skip(1));
                if (dir.Length != 0 && !dir.StartsWith("/D=",StringComparison.OrdinalIgnoreCase)) return 2;
                Install(Validate(dir.Length == 0 ? DefaultFolder : dir.Substring(3)), delegate {});
                return 0;
            }
            using (var mutex = new Mutex(false, "Local\\PerchClientSetup")) {
                if (!mutex.WaitOne(0)) return 3;
                try {
                    var app = new Application();
                    BuildWindow();
                    return app.Run(window);
                } finally { mutex.ReleaseMutex(); }
            }
        } catch (Exception ex) {
            if (args.Length == 0) MessageBox.Show(ex.Message, "Perch Setup", MessageBoxButton.OK, MessageBoxImage.Error);
            else Console.Error.WriteLine(ex.ToString());
            return 1;
        }
    }
}
