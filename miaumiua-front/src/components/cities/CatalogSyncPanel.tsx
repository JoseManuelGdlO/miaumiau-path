import { useState } from "react";
import { BookOpen, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { citiesService, type CatalogSyncResult } from "@/services/citiesService";
import { catalogSyncLabel } from "@/lib/catalog-sync.mjs";

interface CatalogSyncPanelProps {
  canEdit: boolean;
  onSynced: () => void;
}

const statusClass: Record<CatalogSyncResult["status"], string> = {
  connected: "bg-green-100 text-green-800 border-green-200",
  skipped: "bg-gray-100 text-gray-800 border-gray-200",
  error: "bg-red-100 text-red-800 border-red-200",
};

const CatalogSyncPanel = ({ canEdit, onSynced }: CatalogSyncPanelProps) => {
  const { toast } = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [results, setResults] = useState<CatalogSyncResult[] | null>(null);

  if (!canEdit) return null;

  const syncCatalogs = async () => {
    try {
      setSyncing(true);
      const response = await citiesService.syncCityCatalogs();
      const nextResults = response.data.results || [];
      setResults(nextResults);
      const connected = nextResults.filter((item) => item.status === "connected").length;
      const failed = nextResults.filter((item) => item.status === "error").length;
      toast({
        title: failed ? "Sincronización con errores" : "Catálogos sincronizados",
        description: `${connected} conectados, ${failed} con error`,
        variant: failed ? "destructive" : "default",
      });
      onSynced();
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "No se pudieron sincronizar los catálogos",
        variant: "destructive",
      });
    } finally {
      setSyncing(false);
      setConfirmOpen(false);
    }
  };

  return (
    <div className="rounded-md border bg-muted/30 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-full bg-primary/10">
            <BookOpen className="h-4 w-4 text-primary" />
          </div>
          <div>
            <h2 className="font-semibold text-foreground">Catálogos de WhatsApp</h2>
            <p className="text-sm text-muted-foreground">
              Conecta el catálogo de cada ciudad que ya tiene número. Las vinculaciones no se borran.
            </p>
          </div>
        </div>
        <Button type="button" className="gap-2" disabled={syncing} onClick={() => setConfirmOpen(true)}>
          {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <BookOpen className="h-4 w-4" />}
          {syncing ? "Sincronizando..." : "Sincronizar catálogos"}
        </Button>
      </div>

      {results && (
        <div className="mt-4 space-y-2">
          {results.map((item) => (
            <div key={item.cityId} className="flex items-start justify-between gap-3 rounded-md border bg-background px-3 py-2">
              <div>
                <div className="text-sm font-medium">{item.cityName || `Ciudad ${item.cityId}`}</div>
                {item.error && <div className="text-xs text-muted-foreground">{item.error}</div>}
              </div>
              <Badge className={statusClass[item.status]}>{catalogSyncLabel(item.status)}</Badge>
            </div>
          ))}
        </div>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Sincronizar catálogos?</AlertDialogTitle>
            <AlertDialogDescription>
              Se conectará el catálogo de cada ciudad que ya tiene WhatsApp. Los números vinculados se quedan como están.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={syncing}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={syncing} onClick={(event) => {
              event.preventDefault();
              void syncCatalogs();
            }}>
              {syncing ? "Sincronizando..." : "Sincronizar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default CatalogSyncPanel;
