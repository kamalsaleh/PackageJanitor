# The launcher sets AtlasPackages and AtlasOutput, then loads packages.
AtlasSnapshot := function()
 local out,op,k,m,name,n,emit,f,p,info,r,escaped;
 out:=OutputTextFile(AtlasOutput,false);
 SetPrintFormattingStatus(out,false);
 escaped:=function(s)
   return ReplacedString(ReplacedString(ReplacedString(ReplacedString(String(s),"%","%25"),"&","%26"),"\t","%09"),"\n","%0A");
 end;
 emit:=function(name,args,loc)
   local a,names,source;
   source:="";
   if IsList(loc) and Length(loc)>=2 and IsString(loc[1]) then
     source:=Concatenation(loc[1],":",String(loc[2]));
   fi;
   AppendTo(out,"M\t",escaped(name),"\t",escaped(source));
   for a in args do
     names:=NamesFilter(a);
     if IsEmpty(names) then names:=["IsObject"];fi;
     AppendTo(out,"\t",JoinStringsWithSeparator(List(names,escaped),"&"));
   od;
   AppendTo(out,"\n");
 end;
 for p in RecNames(GAPInfo.PackagesLoaded) do
   info:=GAPInfo.PackagesLoaded.(p);
   AppendTo(out,"P\t",escaped(info[3]),"\t",escaped(info[1]),"\t",escaped(info[2]),"\n");
 od;
 if IsBoundGlobal("CAP_INTERNAL_METHOD_NAME_RECORDS_BY_PACKAGE") then
   for p in RecNames(CAP_INTERNAL_METHOD_NAME_RECORDS_BY_PACKAGE) do
     for n in RecNames(CAP_INTERNAL_METHOD_NAME_RECORDS_BY_PACKAGE.(p)) do
       r:=CAP_INTERNAL_METHOD_NAME_RECORDS_BY_PACKAGE.(p).(n);
       AppendTo(out,"C\t",escaped(n),"\t",escaped(p),"\t",escaped(r.return_type));
       for f in r.filter_list do AppendTo(out,"\t",escaped(f));od;
       AppendTo(out,"\n");
     od;
   od;
   for n in RecNames(CAP_INTERNAL_CONSTRUCTIVE_CATEGORIES_RECORD) do
     AppendTo(out,"D\t",escaped(n),"\t",JoinStringsWithSeparator(List(ListOfDefiningOperations(n),escaped),"&"),"\n");
   od;
 fi;
 for op in ShallowCopy(OPERATIONS) do
   name:=NameFunction(op);
   for k in [1..6] do
     for m in MethodsOperation(op,k) do
       if IsBound(m.argFilt) then
         if IsBound(m.location) then emit(name,m.argFilt,m.location);
         else emit(name,m.argFilt,fail);fi;
       fi;
     od;
   od;
 od;
 for f in FILTERS do
   if IsFilter(f) then
     AppendTo(out,"F\t",escaped(NameFunction(f)),"\t",JoinStringsWithSeparator(List(NamesFilter(WITH_IMPS_FLAGS(FLAGS_FILTER(f))),escaped),"&"),"\n");
   fi;
 od;
 AppendTo(out,"END\t",GAPInfo.Version,"\n");
 CloseStream(out);
end;
AtlasSnapshot();
