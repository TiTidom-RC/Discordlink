<?php
/* This file is part of Jeedom.
 *
 * Jeedom is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * Jeedom is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with Jeedom. If not, see <http://www.gnu.org/licenses/>.
 */

require_once dirname(__FILE__) . '/../../../core/php/core.inc.php';
include_file('core', 'authentification', 'php');
if (!isConnect()) {
    include_file('desktop', '404', 'php');
    die();
}
?>
<form class="form-horizontal">
    <fieldset>
        <legend><i class="fas fa-info"></i> {{Plugin}}</legend>
        <div class="form-group">
            <label class="col-lg-3 control-label">{{Version Plugin}}
                <sup><i class="fas fa-question-circle tooltips" title="{{Version du Plugin (A indiquer sur Community)}}"></i></sup>
            </label>
            <div class="col-lg-1">
                <input class="configKey form-control" data-l1key="pluginVersion" readonly />
            </div>
        </div>
        <div class="form-group">
            <label class="col-lg-3 control-label">{{Désactiver les messages de MàJ}}
                <sup><i class="fas fa-question-circle tooltips" title="{{Cocher cette case désactivera les messages de mise à jour du plugin dans le centre de message}}"></i></sup>
            </label>
            <div class="col-lg-1">
                <input type="checkbox" class="configKey" data-l1key="disableUpdateMessage" />
            </div>
        </div>

        <legend><i class="fas fa-university"></i> {{Démon}}</legend>
        <div class="form-group">
            <label class="col-lg-3 control-label">{{Port Socket Interne}}
                <sup><i class="fas fa-exclamation-triangle tooltips" style="color:var(--al-warning-color)!important;" title="{{Le démon devra être redémarré après la modification de ce paramètre}}"></i></sup>
                <sup><i class="fas fa-question-circle tooltips" title="{{[ATTENTION] Ne changez ce paramètre qu'en cas de nécessité. (Défaut = 61116)}}"></i></sup>
            </label>
            <div class="col-lg-1">
                <input class="configKey form-control" data-l1key="socketport" placeholder="61116" />
            </div>
        </div>

        <legend><i class="fas fa-cogs"></i> {{Discord}}</legend>
        <div class="form-group">
            <label class="col-lg-3 control-label">{{Nettoyer le HTML dans les messages}}
                <sup><i class="fas fa-question-circle tooltips" title="{{Supprime automatiquement les balises HTML (ex : icônes Jeedom) des messages envoyés sur Discord}}"></i></sup>
            </label>
            <div class="col-lg-1">
                <input type="checkbox" class="configKey" data-l1key="stripHtml" />
            </div>
        </div>
        <div class="form-group">
            <label class="col-lg-3 control-label">{{Token : }}</label>
            <div class="col-lg-6">
                <input class="configKey form-control" data-l1key="Token" />
            </div>
        </div>
        </br>
        <div class="form-group">
            <label class="col-lg-3 control-label">{{Joue à : }}</label>
            <div class="col-lg-6">
                <input class="configKey form-control" data-l1key="joueA" placeholder="{{Travailler main dans la main avec votre Jeedom}}" />
            </div>
        </div>
    </fieldset>
</form>