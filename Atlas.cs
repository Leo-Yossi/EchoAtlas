using System;
using System.IO;
using System.Text;
using System.Windows.Forms;
using System.Diagnostics;
class Atlas {
 [STAThread] static void Main(){
  Application.EnableVisualStyles();
  string dir=AppDomain.CurrentDomain.BaseDirectory;
  string node=Path.Combine(dir,"node.exe");
  if(!File.Exists(node))node=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"nodejs","node.exe");
  var info=new ProcessStartInfo(File.Exists(node)?node:"node.exe","--no-warnings host.cjs");
  info.WorkingDirectory=dir;
  info.CreateNoWindow=true;info.UseShellExecute=false;
  info.RedirectStandardInput=true;info.RedirectStandardOutput=true;info.RedirectStandardError=true;
  info.StandardErrorEncoding=Encoding.UTF8;
  try{
   using(var p=Process.Start(info)){
    string line;
    while((line=p.StandardOutput.ReadLine())!=null){
     string file="";
     if(line.StartsWith("OPEN http://127.0.0.1:")){
      Process.Start(new ProcessStartInfo(line.Substring(5)){UseShellExecute=true});
      continue;
     }
     if(line=="SAVE"){
      using(var d=new SaveFileDialog{FileName="EchoAtlas.json",Filter="JSON|*.json"}){
       if(d.ShowDialog()==DialogResult.OK)file=d.FileName;
      }
     }else if(line=="SUB"||line=="MEDIA"){
      using(var d=new OpenFileDialog{Title=line=="SUB"?"选择英文或双语字幕":"选择音视频",Filter=line=="SUB"?"字幕|*.srt;*.vtt":"音视频|*.mp4;*.webm;*.wav;*.ogg;*.mp3;*.m4a"}){
       if(d.ShowDialog()==DialogResult.OK)file=d.FileName;
      }
     }
     p.StandardInput.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(file)));
    }
    string message=p.StandardError.ReadToEnd();p.WaitForExit();
    if(p.ExitCode!=0){if(Environment.GetEnvironmentVariable("ATLAS_TEST_DIR")!=null)Console.Error.WriteLine(message);else MessageBox.Show(message,"EchoAtlas 启动失败");}
   }
  }catch(Exception ex){MessageBox.Show("请确认 Node.js 22.19 或更高版本已安装。\n"+ex.Message,"EchoAtlas");}
 }
}

